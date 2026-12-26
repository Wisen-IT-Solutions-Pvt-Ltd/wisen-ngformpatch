import { FormPatchError } from './error';
import type { ArrayChanges, FormChange, JsonMergePatch, JsonPatchOperation, JsonValue } from './models';
import { itemKeys, planKeyed, type KeyedPlan } from './keyed';
import { join, type Cursor, type Settings } from './rules';
import { isArr, isObj, output, own, type Doc, type DocObject } from './snapshot';

/** Both values are objects that are compared member by member. */
const descend = (base: Doc | undefined, target: Doc | undefined, cursor: Cursor): boolean => isObj(base) && isObj(target) && !cursor.field?.atomic;

/** How to compare two arrays item by item; undefined means "replace the array". */
function plan(base: readonly Doc[], target: readonly Doc[], cursor: Cursor, settings: Settings): KeyedPlan | undefined {
  const { strategy, key } = cursor.array ?? { strategy: settings.arrayStrategy };
  if (strategy === 'keyed') return planKeyed(base, target, key!);
  if (strategy === 'replace') return undefined;
  return {
    removed: base.slice(target.length).map((_, i) => target.length + i),
    from: target.map((_, i) => (i < base.length ? i : -1)),
    moved: new Set(),
  };
}

export function toJsonPatch(base: Doc, target: Doc, settings: Settings): JsonPatchOperation[] {
  const operations: JsonPatchOperation[] = [];
  const push = (operation: JsonPatchOperation): void => {
    if (operations.push(operation) > settings.maxOperations) {
      throw new FormPatchError('NFP019', `More than ${settings.maxOperations} operations (maxOperations)`);
    }
  };

  const walk = (b: Doc, t: Doc, cursor: Cursor, path: string): void => {
    if (b === t) return;
    if (descend(b, t, cursor)) {
      const before = b as DocObject;
      const now = t as DocObject;
      for (const key of Object.keys(before)) {
        if (Object.hasOwn(now, key)) continue;
        output(before[key]!, cursor.step(key), join(path, key), true); // refuses to delete excluded fields
        push({ op: 'remove', path: join(path, key) });
      }
      for (const key of Object.keys(now)) {
        const next = cursor.step(key);
        const at = join(path, key);
        if (Object.hasOwn(before, key)) walk(before[key]!, now[key]!, next, at);
        else push({ op: 'add', path: at, value: output(now[key]!, next, at, true) });
      }
      return;
    }
    const items = isArr(b) && isArr(t) && t.length ? plan(b, t, cursor, settings) : undefined;
    if (items) return walkArray(b as readonly Doc[], t as readonly Doc[], items, cursor, path);
    if (!isArr(b) || !isArr(t)) output(b, cursor, path, true);
    push({ op: 'replace', path, value: output(t, cursor, path, true) });
  };

  const walkArray = (b: readonly Doc[], t: readonly Doc[], { removed, from, moved }: KeyedPlan, cursor: Cursor, path: string): void => {
    // 1. Remove from the end, so that the remaining positions stay valid.
    for (const i of [...removed].reverse()) push({ op: 'remove', path: join(path, i) });
    // 2. Add and move, left to right. `order` mirrors the array on the receiving side.
    const gone = new Set(removed);
    const order = b.map((_, i) => i).filter((i) => !gone.has(i));
    let last = -1; // where the previous target item is now
    from.forEach((source, i) => {
      if (source >= 0 && !moved.has(i)) {
        last = order.indexOf(source, last + 1);
        return;
      }
      if (source >= 0) {
        const position = order.indexOf(source);
        order.splice(position, 1);
        if (position < last) last--;
        order.splice(++last, 0, source);
        if (position !== last) push({ op: 'move', from: join(path, position), path: join(path, last) });
      } else {
        order.splice(++last, 0, -1);
        push({ op: 'add', path: join(path, last), value: output(t[i]!, cursor.step(i), join(path, i), true) });
      }
    });
    // 3. All items are in place: change what is inside them.
    from.forEach((source, i) => {
      if (source >= 0) walk(b[source]!, t[i]!, cursor.step(i), join(path, i));
    });
  };

  walk(base, target, settings.root, '');
  return operations;
}

/** Partial JSON and JSON Merge Patch differ only in how they treat null and removed members. */
function merged(base: Doc | undefined, target: Doc, cursor: Cursor, path: string, settings: Settings, merge: boolean): JsonValue {
  if (merge ? isObj(base) && isObj(target) : descend(base, target, cursor)) {
    const before = base as DocObject;
    const now = target as DocObject;
    const out: Record<string, JsonValue> = {};
    for (const key of Object.keys(before)) {
      if (Object.hasOwn(now, key)) continue;
      const at = join(path, key);
      if (!merge && settings.partialDeletion === 'error') {
        throw new FormPatchError('NFP008', "Partial JSON cannot express a removed property. Use jsonPatch() or partialDeletion: 'null'", at);
      }
      output(before[key]!, cursor.step(key), at, true);
      out[key] = null;
    }
    for (const key of Object.keys(now)) {
      const value = own(before, key);
      if (value === now[key]) continue;
      const at = join(path, key);
      out[key] = merged(value, now[key]!, cursor.step(key), at, settings, merge);
      if (merge && out[key] === null) throw notMergeable(at);
    }
    return out;
  }
  if (base !== undefined && !(isArr(base) && isArr(target))) output(base, cursor, path, true);
  if (merge) refuseNulls(target, path);
  return output(target, cursor, path, true);
}

const notMergeable = (path: string): FormPatchError =>
  new FormPatchError('NFP007', 'JSON Merge Patch reads a null member as "delete", so it cannot store null here. Use jsonPatch()', path);

/** Null members of a new object would be dropped by the receiver. Arrays are taken literally. */
export function refuseNulls(value: Doc, path: string): void {
  if (!isObj(value)) return;
  for (const key of Object.keys(value)) {
    if (value[key] === null) throw notMergeable(join(path, key));
    refuseNulls(value[key]!, join(path, key));
  }
}

/** Unchanged objects give `{}`. Any other unchanged root gives the value itself, because `{}` would replace it. */
const whole = (base: Doc, target: Doc, settings: Settings, merge: boolean): JsonValue =>
  base !== target ? merged(base, target, settings.root, '', settings, merge) : isObj(target) ? {} : output(target, settings.root, '', true);

export const toPartial = (base: Doc, target: Doc, settings: Settings): JsonValue => whole(base, target, settings, false);
export const toMergePatch = (base: Doc, target: Doc, settings: Settings): JsonMergePatch => whole(base, target, settings, true);

export function toChanges(base: Doc, target: Doc, settings: Settings): FormChange[] {
  const changes: FormChange[] = [];
  const walk = (b: Doc | undefined, t: Doc | undefined, cursor: Cursor, path: string): void => {
    if (b === t) return;
    if (b === undefined) {
      changes.push({ kind: 'added', path, currentValue: output(t!, cursor, path, false) });
    } else if (t === undefined) {
      changes.push({ kind: 'removed', path, previousValue: output(b, cursor, path, false) });
    } else if (descend(b, t, cursor)) {
      for (const key of new Set([...Object.keys(b as DocObject), ...Object.keys(t as DocObject)])) {
        walk(own(b as DocObject, key), own(t as DocObject, key), cursor.step(key), join(path, key));
      }
    } else {
      const items = isArr(b) && isArr(t) ? plan(b, t, cursor, settings) : undefined;
      if (!items) {
        changes.push({ kind: 'modified', path, previousValue: output(b, cursor, path, false), currentValue: output(t, cursor, path, false) });
        return;
      }
      const before = b as readonly Doc[];
      const now = t as readonly Doc[];
      for (const i of items.removed) walk(before[i], undefined, cursor.step(i), join(path, i));
      items.from.forEach((source, i) => {
        const at = join(path, i);
        if (items.moved.has(i)) changes.push({ kind: 'moved', path: at, from: join(path, source) });
        walk(before[source], now[i], cursor.step(i), at);
      });
    }
  };
  walk(base, target, settings.root, '');
  return changes;
}

/** Undefined when the items cannot be matched by key. */
export function toArrayChanges(base: readonly Doc[], target: readonly Doc[], cursor: Cursor, path: string, settings: Settings): ArrayChanges | undefined {
  const items = planKeyed(base, target, cursor.array!.key!);
  if (!items) return undefined;
  const keys = itemKeys(target, cursor.array!.key!);
  const item = (doc: Doc, i: number): JsonValue => output(doc, cursor.step(i), join(path, i), false);
  const updated: { key: string | number; changes: JsonValue }[] = [];
  items.from.forEach((source, i) => {
    if (source >= 0 && base[source] !== target[i]) {
      updated.push({ key: keys[i]!, changes: merged(base[source], target[i]!, cursor.step(i), join(path, i), settings, false) });
    }
  });
  return {
    added: target.filter((_, i) => items.from[i]! < 0).map(item),
    removed: items.removed.map((i) => item(base[i]!, i)),
    updated,
    reordered: items.moved.size > 0,
  };
}
