import { FormArray, FormControl, FormGroup, type AbstractControl } from '@angular/forms';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormPatchError, trackForm } from 'wisen-ngformpatch';
import { createJsonPatch, createMergePatch, createPartialPatch, diffValues } from 'wisen-ngformpatch/core';
import { applyJson, codeOf, errorOf, json } from '../helpers';

const nn = <T>(value: T) => new FormControl(value, { nonNullable: true });
const evil = (text: string): object => JSON.parse(text) as object;

afterEach(() => expect(({} as { polluted?: unknown }).polluted).toBeUndefined());

describe('prototype pollution', () => {
  it.each(['__proto__', 'constructor', 'prototype'])('refuses the key %s everywhere', (key) => {
    const value = evil(`{"a":{"${key}":{"polluted":true}}}`);
    for (const run of [
      () => createJsonPatch({}, value),
      () => createPartialPatch(value, {}),
      () => createMergePatch({}, value),
      () => diffValues(value, value),
      () => trackForm(nn(value)),
      () => trackForm(new FormGroup({ [key]: nn(1), x: nn(1) } as Record<string, AbstractControl>), key === '__proto__' ? { exclude: [`/${key}`] } : {}),
      () => createJsonPatch({}, {}, { exclude: [`/a/${key}`] }),
      () => createJsonPatch({}, {}, { fields: evil(`{"/${key}/x":{}}`) as never }),
    ]) {
      expect(codeOf(run)).toBe('NFP015');
    }
    const tracker = trackForm(new FormGroup({ a: nn<unknown>(1) }));
    expect(errorOf(() => tracker.rebase(value as never))).toMatchObject({ code: 'NFP003', path: `/a/${key}` });
    expect(codeOf(() => tracker.getChange(`/${key}`))).toBe('NFP015');
    expect(codeOf(() => tracker.restoreValues({ paths: [`/${key}/x`] }))).toBe('NFP015');
    expect(codeOf(() => tracker.prepare({ format: 'partial', alwaysInclude: [`/${key}`] }))).toBe('NFP015');
  });

  it('never reads inherited properties', () => {
    const inherited = Object.create({ secret: 1 }) as object;
    expect(codeOf(() => createPartialPatch({}, inherited))).toBe('NFP001');
    expect(diffValues({}, {})).toEqual([]);
    const tracker = trackForm(new FormGroup({ a: nn(1) }));
    expect([tracker.hasChanged('/toString'), tracker.getChange('/a/hasOwnProperty')]).toEqual([false, undefined]);
    expect(createPartialPatch<object>({}, { toString: 1 })).toEqual({ toString: 1 }); // an ordinary name
    expect(createMergePatch({ valueOf: 1 }, {})).toEqual({ valueOf: null });
  });
});

describe('unsupported values', () => {
  class Money {
    amount = 1;
  }
  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['NaN', NaN],
    ['Infinity', -Infinity],
    ['BigInt', 1n],
    ['symbol', Symbol('x')],
    ['function', () => 1],
    ['Date', new Date()],
    ['Map', new Map([['a', 1]])],
    ['Set', new Set([1])],
    ['Blob', new Blob(['x'])],
    ['File', new File(['x'], 'secret.txt')],
    ['class instance', new Money()],
    ['typed array', new Uint8Array(1)],
    ['boxed string', new String('x')],
    ['symbol keys', { [Symbol('x')]: 1 }],
    ['sparse array', new Array(2)],
    ['toJSON()', { toJSON: () => 'x' }],
  ])('%s is rejected with its path, never dropped or converted', (_, value) => {
    expect(errorOf(() => createPartialPatch({}, { a: [{ b: value }] }))).toMatchObject({ code: 'NFP001' });
    expect(errorOf(() => createPartialPatch({}, { a: [{ b: value }] })).path).toMatch(/^\/a\/0\/b/);
    const form = new FormGroup({ a: new FormControl<unknown>(1), z: nn(1) });
    const tracker = trackForm(form);
    form.controls.a.setValue(value);
    form.controls.z.setValue(2);
    for (const run of [() => tracker.patch(), () => tracker.jsonPatch(), () => tracker.mergePatch(), () => tracker.commit(), () => tracker.prepare({ format: 'partial' })]) {
      expect(codeOf(run)).toBe('NFP001');
    }
    expect(tracker.getBaseline()).toEqual({ a: 1, z: 1 });
  });

  it('undefined can be left out, but not from arrays', () => {
    const options = { undefinedPolicy: 'omit' } as const;
    expect(createPartialPatch<object>({ a: 1 }, { a: 1, b: undefined, c: 2 }, options)).toEqual({ c: 2 });
    expect(codeOf(() => createPartialPatch<object>({}, { a: [undefined] }, options))).toBe('NFP001');
    const form = new FormGroup({ a: new FormControl<unknown>(1), rows: new FormArray([new FormControl<unknown>(1)]) });
    const tracker = trackForm(form, options);
    form.controls.a.setValue(undefined);
    expect(tracker.jsonPatch()).toEqual([{ op: 'remove', path: '/a' }]);
    form.controls.rows.at(0).setValue(undefined);
    expect(codeOf(() => tracker.jsonPatch())).toBe('NFP001');
    form.controls.a.setValue(undefined);
    expect(codeOf(() => trackForm(form.controls.a, options))).toBe('NFP001');
    expect(codeOf(() => trackForm(form, { ...options, baseline: undefined as never, captureBaseline: 'manual' }).rebase(undefined as never))).toBe('NFP003');
  });

  it('never runs getters or toJSON', () => {
    const spy = vi.fn(() => 1);
    const accessor = Object.defineProperty({}, 'a', { enumerable: true, get: spy });
    const list = Object.defineProperty([1], '0', { get: spy });
    class WithToJson {
      toJSON = spy;
    }
    for (const value of [accessor, list, new WithToJson()]) expect(codeOf(() => createPartialPatch({}, { v: value }))).toBe('NFP001');
    expect(spy).not.toHaveBeenCalled();
  });

  it('rejects cycles, but accepts the same object twice', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = [cyclic];
    expect(errorOf(() => trackForm(nn(cyclic)))).toMatchObject({ code: 'NFP002', path: '/self/0' });
    const shared = { x: 1 };
    expect(createPartialPatch<object>({}, { a: shared, b: shared })).toEqual({ a: shared, b: shared });
  });

  it('accepts plain objects without a prototype and from another realm', () => {
    const bare = Object.assign(Object.create(null) as object, { a: 1 });
    expect(createPartialPatch<object>({}, { bare })).toEqual({ bare: { a: 1 } });
    expect(createPartialPatch<object>({}, structuredClone({ a: [{ b: 1 }] }))).toEqual({ a: [{ b: 1 }] });
  });
});

describe('limits fail explicitly', () => {
  const nest = (n: number): unknown => (n ? { a: nest(n - 1) } : 1);
  it('depth, for values and for controls', () => {
    expect(createPartialPatch({}, nest(32))).toEqual(nest(32));
    expect(codeOf(() => createPartialPatch({}, nest(33)))).toBe('NFP009');
    expect(codeOf(() => createPartialPatch({}, nest(5000)))).toBe('NFP009');
    let control: AbstractControl = nn(1);
    for (let i = 0; i < 4; i++) control = new FormGroup({ a: control });
    expect(trackForm(control, { maxDepth: 4 }).hasChanges()).toBe(false);
    expect(errorOf(() => trackForm(control, { maxDepth: 3 }))).toMatchObject({ code: 'NFP009', path: '/a/a/a/a' });
  });
  it('number of values', () => {
    const list = Array.from({ length: 10 }, (_, i) => i);
    expect(createPartialPatch<unknown[]>([], list, { maxNodes: 11 })).toEqual(list);
    expect(codeOf(() => createPartialPatch<unknown[]>([], list, { maxNodes: 10 }))).toBe('NFP019');
    expect(codeOf(() => trackForm(new FormArray(list.map((v) => nn(v))), { maxNodes: 10 }))).toBe('NFP019');
  });
});

describe('privacy', () => {
  it('errors never contain values', () => {
    const secret = 'S3CRET';
    const runs = [
      () => createPartialPatch({ a: secret }, {}),
      () => createMergePatch({ a: secret }, { a: null }),
      () => createPartialPatch({}, { a: { [Symbol(secret)]: secret } }),
      () => createJsonPatch([{ id: secret }], [{ id: secret }, { id: secret }], { arrays: { '': { strategy: 'keyed', key: 'id' } } }),
      () => createJsonPatch({ g: { a: secret } }, { g: secret }, { exclude: ['/g/a'] }),
      () => trackForm(nn(new File([secret], secret))),
    ];
    for (const run of runs) expect(errorOf(run).message).not.toContain(secret);
  });

  it('writes nothing to the console, storage or globals', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    const globals = Object.keys(globalThis);
    const form = new FormGroup({ a: nn('x') });
    const tracker = trackForm(form);
    form.setValue({ a: 'y' });
    tracker.hasChangesSignal();
    tracker.accept(tracker.prepare({ format: 'partial' }));
    try {
      createPartialPatch({}, { a: NaN });
    } catch (e) {
      expect(e).toBeInstanceOf(FormPatchError);
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect([localStorage.length, sessionStorage.length, Object.keys(globalThis)]).toEqual([0, 0, globals]);
  });

  it('nobody can change a baseline through what the tracker returns', () => {
    const form = new FormGroup({ a: nn({ list: [1] }) });
    const tracker = trackForm(form);
    form.setValue({ a: { list: [2] } });
    const change = tracker.changes()[0] as unknown as { previousValue: number[] };
    expect(() => (change.previousValue[0] = 9)).toThrow(TypeError);
    const submission = tracker.prepare({ format: 'partial' });
    expect(() => ((submission.payload as { a: { list: number[] } }).a.list[0] = 9)).toThrow(TypeError);
    tracker.getTarget().a.list[0] = 9;
    expect(tracker.getBaseline()).toEqual({ a: { list: [1] } });
  });
});

describe('exclusion holds for any document', () => {
  it('no payload contains or deletes an excluded path; otherwise it is an error', () => {
    const SECRET = 'TOP-SECRET';
    const mark = (v: unknown, tag: string): unknown =>
      Array.isArray(v) ? v.map((x) => mark(x, tag)) : v && typeof v === 'object' ? { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mark(x, tag)])), secret: `${SECRET}-${tag}` } : v;
    const exclude = Array.from({ length: 14 }, (_, i) => `${'/*'.repeat(i)}/secret`);
    const secrets = (v: unknown, path = ''): [string, unknown][] =>
      v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'secret' ? [[`${path}/${k}`, x] as [string, unknown]] : secrets(x, `${path}/${k}`))) : [];
    let sent = 0;
    fc.assert(
      fc.property(json.object, json.object, fc.constantFrom('replace' as const, 'index' as const), (a, b, arrayStrategy) => {
        const [before, after] = [mark(a, 'old'), mark(b, 'new')];
        let patch;
        try {
          patch = createJsonPatch(before, after, { exclude, arrayStrategy });
        } catch (e) {
          expect((e as FormPatchError).code).toBe('NFP017');
          return;
        }
        if (patch.length) sent++;
        expect(JSON.stringify(patch)).not.toContain(SECRET);
        const result = applyJson(before, patch);
        // Outside of removed array items, every old secret is still there.
        const kept = new Map(secrets(result));
        for (const [path, value] of secrets(before)) if (!/\/\d+(\/|$)/.test(path)) expect(kept.get(path)).toBe(value);
      }),
      { numRuns: 1500 },
    );
    expect(sent).toBeGreaterThan(100);
  });
});
