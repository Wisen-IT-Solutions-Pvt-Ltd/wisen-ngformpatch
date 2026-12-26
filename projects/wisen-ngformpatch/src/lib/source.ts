import type { Unsubscribable } from 'rxjs';
import {
  ɵHIDDEN as HIDDEN,
  ɵdeepFreeze as deepFreeze,
  ɵisArr as isArr,
  ɵisObj as isObj,
  ɵown as own,
  ɵparsePointer as parsePointer,
  type ɵCursor as Cursor,
  type ɵDoc as Doc,
  type ɵReader as Reader,
} from 'wisen-ngformpatch/core';
import type { RestoreOptions, RestoreResult, RestoreSkipReason } from './models';

/** What a tracker compares with its baseline: a form or a model signal. */
export interface Source {
  read(reader: Reader): Doc | undefined;
  /** Drops parts of an outside value that this source does not know. */
  shape(value: Doc, previous: Doc | undefined): Doc;
  /** `current` is undefined when the source could not be read. */
  write(base: Doc, current: Doc | undefined, log: RestoreLog): void;
  status(): string;
  /** Registers signal dependencies. */
  track?(): void;
  connect?(notify: () => void): Unsubscribable;
}

/** Selects paths during a restore and collects the result. */
export class RestoreLog {
  private readonly restored: string[] = [];
  private readonly skipped: { path: string; reason: RestoreSkipReason }[] = [];
  private readonly paths: readonly string[] | undefined;
  private readonly seen = new Set<string>();

  constructor(
    readonly options: RestoreOptions,
    /** Fields whose control holds a non-JSON value. */
    private readonly converted: ReadonlySet<object>,
  ) {
    options.paths?.forEach(parsePointer);
    this.paths = options.paths;
  }

  /** `all`: restore everything here. `below`: a selected path is further down. */
  select(path: string): 'all' | 'below' | undefined {
    if (!this.paths) return 'all';
    this.seen.add(path);
    if (this.paths.some((p) => path === p || path.startsWith(p + '/'))) return 'all';
    return this.paths.some((p) => p.startsWith(path + '/')) ? 'below' : undefined;
  }

  done(path: string): void {
    this.restored.push(path);
  }

  skip(path: string, reason: RestoreSkipReason): void {
    this.skipped.push({ path, reason });
  }

  /** Turns a baseline value back into a control value, or skips the path. */
  revive(doc: Doc, cursor: Cursor, path: string, use: (value: unknown) => void): boolean {
    let problem: RestoreSkipReason | undefined;
    const walk = (value: Doc, at: Cursor): unknown => {
      if (value === HIDDEN) problem ??= 'not-in-snapshot';
      let out: unknown = value;
      if (isArr(value)) out = value.map((v, i) => walk(v, at.step(i)));
      else if (isObj(value)) out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, at.step(k))]));
      if (at.field?.restore) return at.field.restore(out);
      if (at.field && this.converted.has(at.field)) problem ??= 'needs-restore';
      return out;
    };
    const value = walk(doc, cursor);
    if (problem) this.skip(path, problem);
    else {
      use(value);
      this.done(path);
    }
    return !problem;
  }

  result(): RestoreResult {
    const reported = (p: string): boolean => this.skipped.some((s) => s.path === p || p.startsWith(s.path + '/'));
    for (const p of this.paths ?? []) {
      if (p !== '' && !this.seen.has(p) && !reported(p)) this.skip(p, 'missing-control');
    }
    return deepFreeze({ restored: this.restored, skipped: this.skipped, complete: !this.skipped.length });
  }
}

/**
 * Keeps only what `node` or the previous baseline knows. A server usually returns
 * more fields than the form edits; without this they would look like deletions.
 */
export function shapeLike<N>(value: Doc, node: N | undefined, previous: Doc | undefined, open: (node: N) => { list?: readonly N[]; map?: Readonly<Record<string, N>> }): Doc {
  const { list, map } = node === undefined ? {} : open(node);
  if (isArr(value) && list) {
    const old = isArr(previous) ? previous : [];
    return Object.freeze(value.map((v, i) => shapeLike(v, list[i] ?? list[0], old[i] ?? old[0], open)));
  }
  if (!isObj(value) || !map) return value;
  const known = isObj(previous) ? previous : {};
  const out: Record<string, Doc> = {};
  for (const key of Object.keys(value)) {
    if (Object.hasOwn(map, key)) out[key] = shapeLike(value[key]!, map[key], own(known, key), open);
    else if (Object.hasOwn(known, key)) out[key] = value[key]!;
  }
  return Object.freeze(out);
}

