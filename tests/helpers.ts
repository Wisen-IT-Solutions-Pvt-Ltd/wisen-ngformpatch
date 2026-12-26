import fc from 'fast-check';
import jsonpatch, { type Operation } from 'fast-json-patch';
import mergePatchReference from 'json-merge-patch';
import { expect } from 'vitest';
import { FormPatchError, type FormPatchErrorCode, type JsonPatchOperation } from 'wisen-ngformpatch/core';

export const clone = <T>(v: T): T => structuredClone(v);

/** Applies a patch with fast-json-patch, which shares no code with the library and validates each operation. */
export const applyJson = (document: unknown, patch: readonly JsonPatchOperation[]): unknown =>
  jsonpatch.applyPatch(clone(document), clone(patch) as Operation[], true).newDocument;

/** Applies a merge patch with the json-merge-patch package. */
export const applyMerge = (document: unknown, patch: unknown): unknown => mergePatchReference.apply(clone(document), clone(patch));

/** The recursive merge most backends use for partial JSON: null is a value, arrays are replaced. */
export function applyPartial(document: unknown, patch: unknown): unknown {
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(document) || !isObject(patch)) return clone(patch);
  const out = clone(document);
  for (const [k, v] of Object.entries(patch)) out[k] = applyPartial(out[k], v);
  return out;
}

export function errorOf(run: () => unknown): FormPatchError {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(FormPatchError);
    return e as FormPatchError;
  }
  throw new Error('Expected a FormPatchError');
}
export const codeOf = (run: () => unknown): FormPatchErrorCode => errorOf(run).code;

const scalar = fc.oneof(fc.constantFrom<(string | number | boolean | null)[]>(null, true, false, 0, 1, 2, '', 'a', 'b'), fc.integer(), fc.string({ maxLength: 3 }));
/** Few names, so that documents overlap; including the ones that need care in a JSON Pointer. */
const name = fc.constantFrom('a', 'b', 'c', '', 'a/b', 'm~n', '~1', '0', '1', '-', ' ', 'é', 'toString');
export const json = fc.letrec((tie) => ({
  value: fc.oneof({ depthSize: 'medium', withCrossShrink: true }, scalar, tie('object'), tie('array')),
  object: fc.dictionary(name, tie('value'), { maxKeys: 5, noNullPrototype: true }),
  array: fc.array(tie('value'), { maxLength: 5 }),
}));

/** Two arrays that share many items: shuffled, with removals, additions and edits. */
export const keyedPair = fc
  .uniqueArray(fc.integer({ min: 0, max: 14 }), { maxLength: 12 })
  .chain((ids) =>
    fc.record({
      before: fc.constant(ids),
      after: fc.tuple(fc.shuffledSubarray(ids), fc.uniqueArray(fc.integer({ min: 100, max: 105 }), { maxLength: 4 })).chain(([kept, fresh]) => {
        const all = [...kept, ...fresh];
        return fc.shuffledSubarray(all, { minLength: all.length });
      }),
      edits: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 20, maxLength: 20 }),
    }),
  )
  .map(({ before, after, edits }) => ({
    before: before.map((id) => ({ id, n: 0, secret: `s${id}`, tags: ['x'] })),
    after: after.map((id, i) => ({ id, n: edits[i]!, secret: `s${id}`, tags: edits[i] === 3 ? ['x', 'y'] : ['x'] })),
  }));
