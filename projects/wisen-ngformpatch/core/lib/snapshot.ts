import { FormPatchError } from './error';
import type { JsonValue } from './models';
import { assertSafeKey, join, type Cursor, type Settings } from './rules';

/** Stands in a snapshot for a value that `omitFromSnapshot` kept out of it. */
export const HIDDEN: unique symbol = Symbol('hidden');

/** A frozen document. Plain objects and arrays only, own properties only. */
export type Doc = string | number | boolean | null | typeof HIDDEN | readonly Doc[] | DocObject;
export interface DocObject {
  readonly [key: string]: Doc;
}

export const isArr = (v: unknown): v is readonly Doc[] => Array.isArray(v);
export const isObj = (v: unknown): v is DocObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const own = (o: DocObject, key: string): Doc | undefined => (Object.hasOwn(o, key) ? o[key] : undefined);

/** Copies values into frozen documents. One instance reads one document. */
export class Reader {
  private nodes = 0;
  private readonly parents = new Set<object>();
  /** For each object or array of the document: the keys whose control is disabled. */
  readonly disabled = new Map<object, Set<string | number>>();

  /** `converted` collects the fields whose control holds something other than JSON, such as a Date. */
  constructor(
    readonly settings: Settings,
    private readonly converted = new Set<object>(),
  ) {}

  /** Counts one visited value and checks the limits. */
  enter(depth: number, path: string): void {
    if (++this.nodes > this.settings.maxNodes) throw new FormPatchError('NFP019', `More than ${this.settings.maxNodes} values (maxNodes)`, path);
    if (depth > this.settings.maxDepth) throw new FormPatchError('NFP009', `More than ${this.settings.maxDepth} levels (maxDepth)`, path);
  }

  /** Returns undefined only for an undefined value under `undefinedPolicy: 'omit'`. */
  copy(value: unknown, cursor: Cursor, path: string, depth = 0): Doc | undefined {
    if (cursor.omit) return HIDDEN;
    this.enter(depth, path);
    const field = cursor.field;
    if (field?.normalize) {
      if (typeof value === 'object' && value !== null && !isArr(value) && !isPlain(value)) this.converted.add(field);
      try {
        value = field.normalize(value);
      } catch (cause) {
        throw new FormPatchError('NFP010', 'normalize() failed', path, { cause });
      }
    }
    switch (typeof value) {
      case 'string':
      case 'boolean':
        return value;
      case 'number':
        if (Number.isFinite(value)) return value + 0; // -0 becomes 0, as in JSON
        return unsupported('NaN and Infinity', path);
      case 'undefined':
        if (this.settings.undefinedPolicy === 'omit') return undefined;
        throw new FormPatchError('NFP001', "undefined cannot be sent as JSON. Use null, or set undefinedPolicy: 'omit'", path);
      case 'object':
        return value === null ? null : this.copyObject(value, cursor, path, depth);
      default:
        return unsupported(typeof value, path);
    }
  }

  private copyObject(value: object, cursor: Cursor, path: string, depth: number): Doc {
    if (this.parents.has(value)) throw new FormPatchError('NFP002', 'The value contains itself', path);
    const array = Array.isArray(value);
    if (!array && !isPlain(value)) return unsupported(Object.prototype.toString.call(value).slice(8, -1) + ' instances', path);
    if (Object.getOwnPropertySymbols(value).length) return unsupported('symbol keys', path);
    this.parents.add(value);
    const out: Record<string | number, Doc> | Doc[] = array ? [] : {};
    const keys = array ? value.length : Object.keys(value);
    for (let i = 0; i < (typeof keys === 'number' ? keys : keys.length); i++) {
      const key = typeof keys === 'number' ? i : keys[i]!;
      const at = join(path, key);
      if (!array) assertSafeKey(key as string, at);
      const property = Object.getOwnPropertyDescriptor(value, key);
      if (property?.get ?? property?.set) return unsupported('getters and setters', at);
      const next = cursor.step(key);
      if (array) assertItem(next, at);
      const copy = this.copy(property?.value, next, at, depth + 1);
      if (copy !== undefined) (out as Record<string | number, Doc>)[key] = copy;
      else if (array) return noUndefinedItem(at);
    }
    this.parents.delete(value);
    return Object.freeze(out);
  }
}

/** Array items cannot be left out: the others would shift. */
export function assertItem(cursor: Cursor, path: string): void {
  if (cursor.omit) throw new FormPatchError('NFP011', 'omitFromSnapshot cannot leave out array items', path);
}
export const noUndefinedItem = (path: string): never => unsupported('undefined array items', path);

function isPlain(value: object): boolean {
  const proto = Object.getPrototypeOf(value) as object | null;
  // The second check accepts plain objects of another realm (iframe, vm, structuredClone in tests).
  return proto === null || Object.getPrototypeOf(proto) === null;
}

function unsupported(what: string, path: string): never {
  throw new FormPatchError('NFP001', `JSON cannot represent ${what}. Convert the value with normalize, or use omitFromSnapshot`, path);
}

/** Deep equality. Property order is ignored, array order is not. */
export function same(a: Doc | undefined, b: Doc | undefined): boolean {
  if (a === b) return true;
  if (isArr(a)) return isArr(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

/** Value at a parsed pointer, or undefined. */
export function at(doc: Doc | undefined, keys: readonly string[]): Doc | undefined {
  for (const key of keys) {
    if (isArr(doc)) doc = /^(0|[1-9]\d*)$/.test(key) ? doc[Number(key)] : undefined;
    else doc = isObj(doc) ? own(doc, key) : undefined;
  }
  return doc;
}

export const conflict = (message: string, path: string): FormPatchError => new FormPatchError('NFP017', message, path);

/**
 * Mutable JSON copy of a document. `strict` is for payloads: it refuses a value
 * that contains an excluded path, because the receiver would lose that field.
 */
export function output(doc: Doc, cursor: Cursor, path: string, strict: boolean): JsonValue {
  if (doc === HIDDEN) {
    if (strict) throw conflict('A value left out by omitFromSnapshot cannot be sent', path);
    return null;
  }
  if (typeof doc !== 'object' || doc === null) return doc;
  const lost = (p: string): never => {
    throw conflict(
      "This update would delete an excluded field on the server. For arrays, use jsonPatch() with strategy 'keyed' or 'index'",
      p,
    );
  };
  if (isArr(doc)) {
    return doc.map((v, i) => {
      const next = cursor.step(i);
      if (!next.hidden) return output(v, next, join(path, i), strict);
      return strict ? lost(join(path, i)) : null;
    });
  }
  const out: Record<string, JsonValue> = {};
  for (const key of Object.keys(doc)) {
    const next = cursor.step(key);
    const hidden = next.hidden || doc[key] === HIDDEN;
    if (!hidden) out[key] = output(doc[key]!, next, join(path, key), strict);
    else if (strict) lost(join(path, key));
  }
  return out;
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}
