import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createJsonPatch, type JsonValue } from 'wisen-ngformpatch/core';
import { applyJson, clone, codeOf, json, keyedPair } from '../helpers';

const RUNS = { numRuns: 1500 };

describe('RFC 6902: examples', () => {
  const index = { arrayStrategy: 'index' } as const;
  // Documents from RFC 6902 appendix A. Expected operations are ours; the results must match the RFC.
  it.each<[string, JsonValue, JsonValue, JsonValue]>([
    ['A.1 add an object member', { foo: 'bar' }, { baz: 'qux', foo: 'bar' }, [{ op: 'add', path: '/baz', value: 'qux' }]],
    ['A.3 remove an object member', { baz: 'qux', foo: 'bar' }, { foo: 'bar' }, [{ op: 'remove', path: '/baz' }]],
    ['A.4 remove the last array element', { foo: ['bar', 'baz'] }, { foo: ['bar'] }, [{ op: 'remove', path: '/foo/1' }]],
    ['A.5 replace a value', { baz: 'qux', foo: 'bar' }, { baz: 'boo', foo: 'bar' }, [{ op: 'replace', path: '/baz', value: 'boo' }]],
    ['A.10 add a nested object', { foo: 'bar' }, { foo: 'bar', child: { grandchild: {} } }, [{ op: 'add', path: '/child', value: { grandchild: {} } }]],
    ['A.14 ~ escape ordering', { '/': 9, '~1': 10 }, { '/': 9, '~1': 11 }, [{ op: 'replace', path: '/~01', value: 11 }]],
    ['A.16 add an array value', { foo: ['bar'] }, { foo: ['bar', ['abc', 'def']] }, [{ op: 'add', path: '/foo/1', value: ['abc', 'def'] }]],
    ['root replacement, object to array', { a: 1 }, [1], [{ op: 'replace', path: '', value: [1] }]],
    ['root replacement, scalar', 1, null, [{ op: 'replace', path: '', value: null }]],
    ['slash in a name', { 'a/b': 'old' }, { 'a/b': 'new' }, [{ op: 'replace', path: '/a~1b', value: 'new' }]],
    ['tilde in a name', { 'm~n': 1 }, { 'm~n': 2 }, [{ op: 'replace', path: '/m~0n', value: 2 }]],
    ['empty name', { '': 1 }, { '': 2 }, [{ op: 'replace', path: '/', value: 2 }]],
    ['numeric name', { '0': 1, '10': 1 }, { '0': 1, '10': 2 }, [{ op: 'replace', path: '/10', value: 2 }]],
    ['special characters', { 'c%d "é\\': 1 }, { 'c%d "é\\': 2 }, [{ op: 'replace', path: '/c%d "é\\', value: 2 }]],
    ['null is a value', { a: 1 }, { a: null }, [{ op: 'replace', path: '/a', value: null }]],
    ['nested removal', { a: { b: 1, c: 2 } }, { a: { c: 2 } }, [{ op: 'remove', path: '/a/b' }]],
    ['no change', { a: [1, { b: null }] }, { a: [1, { b: null }] }, []],
    ['property order is not a change', { a: 1, b: 2 }, { b: 2, a: 1 }, []],
  ])('%s', (_, before, after, expected) => {
    const patch = createJsonPatch(before, after, index);
    expect(patch).toEqual(expected);
    expect(applyJson(before, patch)).toEqual(after);
  });

  it('replaces whole arrays by default and removes from the end with index', () => {
    expect(createJsonPatch({ a: [1, 2, 3] }, { a: [1] })).toEqual([{ op: 'replace', path: '/a', value: [1] }]);
    expect(createJsonPatch({ a: [1, 2, 3] }, { a: [1] }, index)).toEqual([{ op: 'remove', path: '/a/2' }, { op: 'remove', path: '/a/1' }]);
    expect(createJsonPatch({ a: [1, 2, 3] }, { a: [] }, index)).toEqual([{ op: 'replace', path: '/a', value: [] }]);
  });

  it('uses positions, never keys, in keyed paths', () => {
    const arrays = { '/products': { strategy: 'keyed', key: 'id' } } as const;
    const before = { products: [{ id: 101, quantity: 1 }, { id: 102, quantity: 2 }] };
    const after = { products: [{ id: 101, quantity: 3 }, { id: 103, quantity: 1 }] };
    expect(createJsonPatch(before, after, { arrays })).toEqual([
      { op: 'remove', path: '/products/1' },
      { op: 'add', path: '/products/1', value: { id: 103, quantity: 1 } },
      { op: 'replace', path: '/products/0/quantity', value: 3 },
    ]);
  });

  it('moves one item with one operation', () => {
    const rows = [1, 2, 3, 4, 5].map((id) => ({ id }));
    const arrays = { '': { strategy: 'keyed', key: 'id' } } as const;
    const order = (...ids: number[]) => ids.map((id) => ({ id }));
    expect(createJsonPatch(rows, order(2, 3, 4, 5, 1), { arrays })).toEqual([{ op: 'move', from: '/0', path: '/4' }]);
    expect(createJsonPatch(rows, order(5, 1, 2, 3, 4), { arrays })).toEqual([{ op: 'move', from: '/4', path: '/0' }]);
  });
});

describe('RFC 6902: properties (applied with fast-json-patch)', () => {
  it.each(['replace', 'index'] as const)('patch(before) equals after for any two documents, %s arrays', (arrayStrategy) => {
    fc.assert(
      fc.property(json.value, json.value, (before, after) => {
        const inputs = clone([before, after]);
        const patch = createJsonPatch(before, after, { arrayStrategy });
        expect(applyJson(before, patch)).toEqual(after);
        expect(createJsonPatch(before, after, { arrayStrategy })).toEqual(patch); // deterministic
        expect([before, after]).toEqual(inputs); // inputs untouched
        expect(createJsonPatch(before, clone(before), { arrayStrategy })).toEqual([]);
      }),
      RUNS,
    );
  });

  it('holds for keyed arrays with moves, additions, removals and edits', () => {
    fc.assert(
      fc.property(keyedPair, ({ before, after }) => {
        const arrays = { '/rows': { strategy: 'keyed', key: 'id' }, '/rows/*/tags': { strategy: 'index' } } as const;
        const patch = createJsonPatch({ rows: before }, { rows: after }, { arrays });
        expect(applyJson({ rows: before }, patch)).toEqual({ rows: after });
      }),
      RUNS,
    );
  });

  it('never sends an excluded field of a keyed item, and the receiver keeps it', () => {
    fc.assert(
      fc.property(keyedPair, ({ before, after }) => {
        // The form changes every secret; none of that may leave.
        const leaked = after.map((r) => ({ ...r, secret: 'LEAK' }));
        const patch = createJsonPatch({ rows: before }, { rows: leaked }, { exclude: ['/rows/*/secret'], arrays: { '/rows': { strategy: 'keyed', key: 'id' } } });
        expect(JSON.stringify(patch)).not.toMatch(/LEAK|secret/);
        const known = new Set(before.map((r) => r.id));
        const expected = after.map(({ secret, ...r }) => (known.has(r.id) ? { ...r, secret } : r));
        expect(applyJson({ rows: before }, patch)).toEqual({ rows: expected });
      }),
      RUNS,
    );
  });

  it('is independent of property order', () => {
    const reverse = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(reverse) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverse(x)])) : v;
    fc.assert(fc.property(json.value, (doc) => void expect(createJsonPatch(doc, reverse(doc))).toEqual([])));
  });
});

it('stops at maxOperations instead of returning part of a patch', () => {
  const after = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, i]));
  expect(codeOf(() => createJsonPatch({}, after, { maxOperations: 10 }))).toBe('NFP019');
  expect(createJsonPatch({}, after, { maxOperations: 11 })).toHaveLength(11);
});
