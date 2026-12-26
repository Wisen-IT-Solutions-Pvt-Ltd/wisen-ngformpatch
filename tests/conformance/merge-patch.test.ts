import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FormPatchError, createMergePatch, createPartialPatch, type JsonValue } from 'wisen-ngformpatch/core';
import { applyMerge, applyPartial, codeOf, errorOf, json } from '../helpers';

/** RFC 7396, section 2, written from its pseudocode: a second oracle besides json-merge-patch. */
function rfcMerge(target: unknown, patch: unknown): unknown {
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(patch)) return patch;
  const out: Record<string, unknown> = isObject(target) ? { ...target } : {};
  for (const [name, value] of Object.entries(patch)) {
    if (value === null) delete out[name];
    else out[name] = rfcMerge(out[name], value);
  }
  return out;
}

/** True when no merge patch can produce `after`: null must be stored as an object member. */
function needsStoredNull(before: unknown, after: unknown): boolean {
  if (typeof after !== 'object' || after === null || Array.isArray(after)) return false;
  const old = typeof before === 'object' && before !== null && !Array.isArray(before) ? (before as Record<string, unknown>) : {};
  return Object.entries(after).some(([k, v]) => (v === null ? !(Object.hasOwn(old, k) && old[k] === null) : needsStoredNull(Object.hasOwn(old, k) ? old[k] : undefined, v)));
}

describe('RFC 7396: appendix A, as before/after pairs', () => {
  it.each<[JsonValue, JsonValue, JsonValue]>([
    [{ a: 'b' }, { a: 'c' }, { a: 'c' }],
    [{ a: 'b' }, { a: 'b', b: 'c' }, { b: 'c' }],
    [{ a: 'b' }, {}, { a: null }],
    [{ a: 'b', b: 'c' }, { b: 'c' }, { a: null }],
    [{ a: ['b'] }, { a: 'c' }, { a: 'c' }],
    [{ a: 'c' }, { a: ['b'] }, { a: ['b'] }],
    [{ a: { b: 'c' } }, { a: { b: 'd' } }, { a: { b: 'd' } }],
    [{ a: [{ b: 'c' }] }, { a: [1] }, { a: [1] }],
    [['a', 'b'], ['c', 'd'], ['c', 'd']],
    [{ a: 'b' }, ['c'], ['c']],
    [{ a: 'foo' }, null, null],
    [{ a: 'foo' }, 'bar', 'bar'],
    [{ e: null }, { e: null, a: 1 }, { a: 1 }],
    [[1, 2], { a: 'b' }, { a: 'b' }],
    [{}, { a: { bb: {} } }, { a: { bb: {} } }],
    [{ a: 1 }, { a: 1 }, {}],
    [{ a: [1, null] }, { a: [{ x: null }] }, { a: [{ x: null }] }], // nulls inside arrays are literal
    [[1], [1], [1]], // {} would turn the array into an object
  ])('%j -> %j', (before, after, patch) => {
    expect(createMergePatch(before, after)).toEqual(patch);
    expect(rfcMerge(before, patch)).toEqual(after);
    expect(applyMerge(before, patch)).toEqual(after);
  });

  it.each<[string, JsonValue, JsonValue]>([
    ['/a', { a: 1 }, { a: null }],
    ['/a', {}, { a: null }],
    ['/a/b', { a: 1 }, { a: { b: null } }],
    ['/a/b/c', {}, { a: { b: { c: null } } }],
    ['/a', 1, { a: null }],
  ])('refuses to store null at %s: %j -> %j', (path, before, after) => {
    const error = errorOf(() => createMergePatch(before, after));
    expect([error.code, error.path]).toEqual(['NFP007', path]);
    expect(error.message).toContain('jsonPatch()');
  });

  it('applies to any two documents, or fails exactly when null would have to be stored', () => {
    let failures = 0;
    fc.assert(
      fc.property(json.value, json.value, (before, after) => {
        try {
          const patch = createMergePatch(before, after);
          expect(rfcMerge(before, patch)).toEqual(after);
          expect(needsStoredNull(before, after)).toBe(false);
        } catch (e) {
          if (!(e instanceof FormPatchError)) throw e;
          expect(e.code).toBe('NFP007');
          expect(needsStoredNull(before, after)).toBe(true);
          failures++;
        }
      }),
      { numRuns: 2000 },
    );
    expect(failures).toBeGreaterThan(50); // both branches were exercised
  });
});

describe('partial JSON', () => {
  it('keeps null, false, 0, "" and [] and leaves out what did not change', () => {
    const before = { a: 1, b: true, c: 5, d: 'x', e: [1], f: { g: 1, h: 2 }, same: 1 };
    const after = { a: null, b: false, c: 0, d: '', e: [], f: { g: 1, h: 3 }, same: 1, fresh: { i: null } };
    expect(createPartialPatch<object, unknown>(before, after)).toEqual({ a: null, b: false, c: 0, d: '', e: [], f: { h: 3 }, fresh: { i: null } });
    expect(createPartialPatch(before, before)).toEqual({});
  });

  it('refuses to drop a deletion silently', () => {
    const remove = (partialDeletion: 'error' | 'null') => createPartialPatch<object>({ a: 1, b: { c: 1, d: 1 } }, { a: 1, b: { d: 1 } }, { partialDeletion });
    expect(errorOf(() => remove('error'))).toMatchObject({ code: 'NFP008', path: '/b/c' });
    expect(remove('null')).toEqual({ b: { c: null } });
  });

  it('sends atomic objects whole', () => {
    const before = { price: { amount: 1, currency: 'INR' }, n: { x: 1 } };
    const after = { price: { amount: 2, currency: 'INR' }, n: { x: 1 } };
    expect(createPartialPatch(before, after, { fields: { '/price': { atomic: true } } })).toEqual({ price: { amount: 2, currency: 'INR' } });
  });

  it('merges back to the target for any two documents without deletions', () => {
    fc.assert(
      fc.property(json.value, json.value, (before, after) => {
        try {
          expect(applyPartial(before, createPartialPatch<unknown, unknown>(before, after))).toEqual(after);
        } catch (e) {
          if (!(e instanceof FormPatchError)) throw e;
          expect(e.code).toBe('NFP008');
        }
      }),
      { numRuns: 2000 },
    );
    expect(codeOf(() => createPartialPatch<object>({ a: 1 }, {}))).toBe('NFP008');
  });
});
