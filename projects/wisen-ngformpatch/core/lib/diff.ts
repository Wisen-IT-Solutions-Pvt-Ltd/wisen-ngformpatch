import type { DiffOptions, FormChange, JsonMergePatch, JsonPatchOperation, PatchPayload } from './models';
import { toChanges, toJsonPatch, toMergePatch, toPartial } from './patch';
import { compile, type Settings } from './rules';
import { Reader, deepFreeze, type Doc } from './snapshot';
import { Targeting } from './target';

/** Reads both values and returns the baseline with its effective target. */
function compare(previous: unknown, current: unknown, options: DiffOptions): { base: Doc; target: Doc; settings: Settings } {
  const settings = compile(options);
  const read = (value: unknown): Doc => new Reader(settings).copy(value, settings.root, '') ?? null;
  const base = read(previous);
  const targeting = new Targeting(settings, new Map());
  const target = targeting.run(base, read(current));
  if (targeting.problem) throw targeting.problem;
  return { base, target, settings };
}

/** Lists every difference between two JSON-compatible values. */
export function diffValues(previous: unknown, current: unknown, options: DiffOptions = {}): readonly FormChange[] {
  const { base, target, settings } = compare(previous, current, options);
  return deepFreeze(toChanges(base, target, settings));
}

/** The changed properties only, as an application-defined partial document. */
export function createPartialPatch<T, P = PatchPayload<T>>(previous: T, current: T, options: DiffOptions = {}): P {
  const { base, target, settings } = compare(previous, current, options);
  return toPartial(base, target, settings) as P;
}

/** RFC 6902 operations that turn `previous` into the effective target. */
export function createJsonPatch(previous: unknown, current: unknown, options: DiffOptions = {}): JsonPatchOperation[] {
  const { base, target, settings } = compare(previous, current, options);
  return toJsonPatch(base, target, settings);
}

/** RFC 7396 document that turns `previous` into the effective target. Throws NFP007 when that is impossible. */
export function createMergePatch(previous: unknown, current: unknown, options: DiffOptions = {}): JsonMergePatch {
  const { base, target, settings } = compare(previous, current, options);
  return toMergePatch(base, target, settings);
}
