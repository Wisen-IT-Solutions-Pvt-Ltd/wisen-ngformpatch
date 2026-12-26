import { FormPatchError } from './error';
import type { ArrayDiffOptions } from './models';
import { itemKeys, keyProblem } from './keyed';
import { FREE, join, type Cursor, type Settings } from './rules';
import { HIDDEN, conflict, isArr, isObj, own, output, same, type Doc } from './snapshot';

type Disabled = ReadonlyMap<object, ReadonlySet<string | number>>;

/**
 * Computes the effective target: the baseline, plus every change that may be sent.
 * Excluded and disabled fields keep their baseline value, and differences that a
 * custom `equal` accepts are dropped.
 *
 * Unchanged parts are returned by identity, so `target === baseline` means "no changes".
 */
export class Targeting {
  /** Set when the target would be a guess. Payloads must not be generated then. */
  problem: FormPatchError | undefined;
  /** Counts hidden values that differ from the baseline, which makes matching by position doubtful. */
  private mismatches = 0;

  constructor(
    private readonly settings: Settings,
    private readonly disabled: Disabled,
  ) {}

  run(base: Doc, current: Doc): Doc {
    const root = this.settings.root;
    return root.hidden || this.disabled.has(ROOT) ? base : this.merge(base, current, root, '');
  }

  private isHidden(parent: object, key: string | number, cursor: Cursor): boolean {
    return cursor.hidden || !!this.disabled.get(parent)?.has(key);
  }

  private keep(base: Doc | undefined, current: Doc | undefined): void {
    if (base === HIDDEN || current === HIDDEN || !same(base, current)) this.mismatches++;
  }

  private merge(base: Doc, current: Doc, cursor: Cursor, path: string): Doc {
    if (base === current) return base;
    if (cursor.field?.equal) {
      try {
        if (cursor.field.equal(output(base, FREE, path, false), output(current, FREE, path, false))) return base;
      } catch (cause) {
        throw new FormPatchError('NFP010', 'equal() failed', path, { cause });
      }
    }
    if (isArr(base) && isArr(current)) return this.mergeArrays(base, current, cursor, path);
    if (!isObj(base) || !isObj(current)) {
      const value = this.added(current, cursor, path);
      return value === undefined ? base : value; // null is a value
    }

    const out: Record<string, Doc> = {};
    let changed = false;
    for (const key of Object.keys(base)) {
      const next = cursor.step(key);
      const before = base[key]!;
      const now = own(current, key);
      if (this.isHidden(current, key, next)) {
        this.keep(before, now);
        out[key] = before;
      } else if (now === undefined) {
        changed = true;
      } else {
        out[key] = this.merge(before, now, next, join(path, key));
        changed ||= out[key] !== before;
      }
    }
    for (const key of Object.keys(current)) {
      if (Object.hasOwn(base, key)) continue;
      const next = cursor.step(key);
      if (this.isHidden(current, key, next)) {
        this.mismatches++;
        continue;
      }
      const value = this.added(current[key]!, next, join(path, key));
      if (value !== undefined) {
        out[key] = value;
        changed = true;
      }
    }
    return changed ? Object.freeze(out) : base;
  }

  /** A value without a baseline: hidden parts are left out. Undefined when nothing visible remains. */
  private added(value: Doc, cursor: Cursor, path: string): Doc | undefined {
    if (typeof value !== 'object' || value === null || (cursor === FREE && !this.disabled.size)) return value;
    if (isArr(value)) return Object.freeze(value.map((item, i) => this.addedItem(value, item, i, cursor, path)));
    const out: Record<string, Doc> = {};
    const keys = Object.keys(value);
    for (const key of keys) {
      const next = cursor.step(key);
      if (this.isHidden(value, key, next)) continue;
      const part = this.added((value as Record<string, Doc>)[key]!, next, join(path, key));
      if (part !== undefined) out[key] = part;
    }
    return keys.length && !Object.keys(out).length ? undefined : Object.freeze(out);
  }

  private addedItem(items: readonly Doc[], item: Doc, i: number, cursor: Cursor, path: string): Doc {
    const next = cursor.step(i);
    const at = join(path, i);
    const value = this.isHidden(items, i, next) ? undefined : this.added(item, next, at);
    if (value !== undefined) return value;
    this.problem ??= conflict('A new array item cannot be disabled or excluded: leaving it out would shift the others', at);
    return item;
  }

  private mergeArrays(base: readonly Doc[], current: readonly Doc[], cursor: Cursor, path: string): Doc {
    const options = cursor.array ?? ({ strategy: this.settings.arrayStrategy } satisfies ArrayDiffOptions);
    let match = (i: number): number => i;
    let { strategy } = options;
    if (options.strategy === 'keyed') {
      const problem = keyProblem(base, options, path, 'baseline') ?? keyProblem(current, options, path, 'current');
      if (problem) {
        if (options.onKeyConflict !== 'replace') this.problem ??= problem;
        strategy = 'replace';
      } else {
        const positions = new Map(itemKeys(base, options.key!).map((key, i) => [key, i]));
        const keys = itemKeys(current, options.key!);
        match = (i) => (keys[i] === undefined ? -1 : (positions.get(keys[i]) ?? -1));
      }
    }
    const before = this.mismatches;
    const items = current.map((item, i) => {
      const old = base[match(i)];
      if (old === undefined) return this.addedItem(current, item, i, cursor, path);
      const next = cursor.step(i);
      if (!this.isHidden(current, i, next)) return this.merge(old, item, next, join(path, i));
      this.keep(old, item);
      return old;
    });
    const resized = base.length !== current.length;
    if (!resized && items.every((item, i) => item === base[i])) return base;
    if (strategy !== 'keyed' && this.mismatches > before && (resized || strategy === 'replace')) {
      this.problem ??= conflict(
        "It is unclear which array item keeps which disabled or excluded value. Use strategy 'keyed', or disabledControls: 'include'",
        path,
      );
    }
    return Object.freeze(items);
  }
}

/** Key in the disabled map for a form that is disabled as a whole. */
export const ROOT: object = Object.freeze({});
