import { FormArray, FormBuilder, FormControl, FormGroup, FormRecord, UntypedFormControl, UntypedFormGroup, Validators, type AbstractControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { trackForm, type FormPatchOptions } from 'wisen-ngformpatch';
import { applyJson, applyMerge, applyPartial, codeOf, errorOf } from '../helpers';

const nn = <T>(value: T) => new FormControl(value, { nonNullable: true });
const customer = () =>
  new FormGroup({
    id: nn(101),
    name: nn('John'),
    email: nn('john@example.com'),
    age: nn(25),
    address: new FormGroup({ city: nn('Chennai'), country: nn('India'), location: new FormGroup({ lat: nn(13.08), lon: nn(80.27) }) }),
  });
const row = (id: number | null, quantity: number) => new FormGroup({ id: new FormControl(id), quantity: nn(quantity) });
const order = (...rows: [number | null, number][]) => new FormGroup({ products: new FormArray(rows.map(([id, q]) => row(id, q))) });
const keyed: FormPatchOptions = { arrays: { '/products': { strategy: 'keyed', key: 'id' } } };

describe('payloads', () => {
  it('sends only what changed, in all three formats', () => {
    const form = customer();
    const tracker = trackForm(form);
    form.patchValue({ age: 26, address: { city: 'Bangalore' } });
    expect(tracker.patch()).toEqual({ age: 26, address: { city: 'Bangalore' } });
    expect(tracker.mergePatch()).toEqual({ age: 26, address: { city: 'Bangalore' } });
    expect(tracker.jsonPatch()).toEqual([
      { op: 'replace', path: '/age', value: 26 },
      { op: 'replace', path: '/address/city', value: 'Bangalore' },
    ]);
    for (const [apply, patch] of [[applyPartial, tracker.patch()], [applyMerge, tracker.mergePatch()], [applyJson, tracker.jsonPatch()]] as const) {
      expect((apply as (d: unknown, p: unknown) => unknown)(tracker.getBaseline(), patch)).toEqual(form.getRawValue());
    }
  });

  it('compares values, not the dirty flag', () => {
    const form = customer();
    const tracker = trackForm(form);
    form.controls.name.markAsDirty();
    expect([form.dirty, tracker.hasChanges()]).toEqual([true, false]);
    form.controls.name.setValue('David'); // programmatic: marks nothing dirty
    form.markAsPristine();
    expect([form.dirty, tracker.hasChanges()]).toEqual([false, true]);
    form.controls.name.setValue('John');
    expect(tracker.hasChanges()).toBe(false);
    expect([tracker.patch(), tracker.jsonPatch(), tracker.mergePatch(), tracker.changes()]).toEqual([{}, [], {}, []]);
  });

  it('sees silent and onlySelf updates in fresh queries', () => {
    const form = customer();
    const tracker = trackForm(form);
    form.controls.age.setValue(30, { emitEvent: false });
    form.controls.address.controls.city.setValue('Madurai', { onlySelf: true });
    expect(form.value.address?.city).toBe('Chennai'); // Angular has not updated the parents
    expect(tracker.patch()).toEqual({ age: 30, address: { city: 'Madurai' } });
  });

  it('sees updateOn blur/submit controls once Angular has the value', () => {
    const form = new FormGroup({ a: new FormControl('x', { updateOn: 'blur' }), b: new FormControl('x', { updateOn: 'submit' }) });
    const tracker = trackForm(form);
    form.setValue({ a: 'y', b: 'z' });
    expect(tracker.patch()).toEqual({ a: 'y', b: 'z' });
  });

  it('works with FormRecord, untyped forms, FormBuilder and single controls', () => {
    const record = new FormRecord<FormControl<boolean>>({ news: nn(true) });
    const r = trackForm(record);
    record.addControl('offers', nn(false));
    expect(r.patch()).toEqual({ offers: false });

    const untyped = new UntypedFormGroup({ a: new UntypedFormControl({ x: 1, y: [1] }) });
    const u = trackForm(untyped);
    untyped.get('a')!.setValue({ y: [1], x: 1 });
    expect(u.hasChanges()).toBe(false); // new reference, other property order, same value
    untyped.get('a')!.setValue({ x: 2, y: [1] });
    expect(u.patch()).toEqual({ a: { x: 2 } });

    const built = new FormBuilder().nonNullable.group({ tags: [['a', 'b']] });
    const b = trackForm(built);
    built.controls.tags.setValue(['a']);
    expect(b.patch()).toEqual({ tags: ['a'] });

    const single = nn('x');
    const s = trackForm(single);
    single.setValue('y');
    expect(s.jsonPatch()).toEqual([{ op: 'replace', path: '', value: 'y' }]);
    const list = new FormArray([nn(1)]);
    const l = trackForm(list);
    expect([l.patch(), l.mergePatch(), l.jsonPatch()]).toEqual([[1], [1], []]); // {} would not mean "unchanged"
  });

  it('handles controls that are added and removed', () => {
    const form = new FormGroup<Record<string, AbstractControl>>({ a: nn(1), b: nn(2) });
    const tracker = trackForm(form);
    form.removeControl('b');
    form.addControl('c', new FormGroup({ d: nn(3) }));
    expect(tracker.jsonPatch()).toEqual([{ op: 'remove', path: '/b' }, { op: 'add', path: '/c', value: { d: 3 } }]);
    expect(tracker.mergePatch()).toEqual({ b: null, c: { d: 3 } });
    expect(codeOf(() => tracker.patch())).toBe('NFP008');
    expect(tracker.changes().map((c) => [c.kind, c.path])).toEqual([['removed', '/b'], ['added', '/c']]);
  });

  it('refuses explicit null in a merge patch and sends it in the others', () => {
    const form = new FormGroup({ middleName: new FormControl<string | null>('K') });
    const tracker = trackForm(form);
    form.setValue({ middleName: null });
    expect(errorOf(() => tracker.mergePatch())).toMatchObject({ code: 'NFP007', path: '/middleName' });
    expect(tracker.patch()).toEqual({ middleName: null });
    expect(tracker.jsonPatch()).toEqual([{ op: 'replace', path: '/middleName', value: null }]);
  });
});

describe('changes', () => {
  it('returns immutable records with paths, counts and lookups', () => {
    const form = customer();
    const tracker = trackForm(form);
    form.patchValue({ name: 'David', address: { city: 'Salem' } });
    expect(tracker.changes()).toEqual([
      { kind: 'modified', path: '/name', previousValue: 'John', currentValue: 'David' },
      { kind: 'modified', path: '/address/city', previousValue: 'Chennai', currentValue: 'Salem' },
    ]);
    expect(Object.isFrozen(tracker.changes()[0])).toBe(true);
    expect([tracker.changedPaths(), tracker.changeCount()]).toEqual([['/name', '/address/city'], 2]);
    expect(['/address/city', '/address', '', '/age', '/address/country', '/nope'].map((p) => tracker.hasChanged(p))).toEqual([true, true, true, false, false, false]);
    expect(tracker.getChange('/name')).toEqual(tracker.changes()[0]);
    expect(tracker.getChange('/age')).toBeUndefined();
    expect(tracker.getChange('/address')).toMatchObject({ kind: 'modified', currentValue: { city: 'Salem', country: 'India' } });
    expect(codeOf(() => tracker.hasChanged('name'))).toBe('NFP004');
  });
});

describe('FormArray', () => {
  it('replaces whole arrays by default', () => {
    const form = order([101, 1], [102, 2]);
    const tracker = trackForm(form);
    form.controls.products.at(0).controls.quantity.setValue(3);
    form.controls.products.removeAt(1);
    form.controls.products.push(row(103, 1));
    const products = [{ id: 101, quantity: 3 }, { id: 103, quantity: 1 }];
    expect(tracker.patch()).toEqual({ products });
    expect(tracker.mergePatch()).toEqual({ products });
    expect(tracker.jsonPatch()).toEqual([{ op: 'replace', path: '/products', value: products }]);
    expect(tracker.hasChanged('/products/0/quantity')).toBe(true);
    form.controls.products.clear();
    expect(tracker.patch()).toEqual({ products: [] });
  });

  it('gives correct positions with index and keyed strategies', () => {
    const edits = (form: ReturnType<typeof order>) => {
      form.controls.products.removeAt(0);
      form.controls.products.at(0).controls.quantity.setValue(9);
      form.controls.products.insert(0, row(104, 4));
    };
    for (const config of [{ arrayStrategy: 'index' } as const, keyed]) {
      const form = order([101, 1], [102, 2], [103, 3]);
      const tracker = trackForm(form, config);
      const before = tracker.getBaseline();
      edits(form);
      expect(applyJson(before, tracker.jsonPatch())).toEqual(form.getRawValue());
    }
  });

  it('describes keyed changes, moves included', () => {
    const form = order([101, 1], [102, 2], [103, 3]);
    const tracker = trackForm(form, keyed);
    const moved = form.controls.products.at(2);
    form.controls.products.removeAt(2);
    form.controls.products.insert(0, moved);
    expect(tracker.jsonPatch()).toEqual([{ op: 'move', from: '/products/2', path: '/products/0' }]);
    expect(tracker.changes()).toEqual([{ kind: 'moved', from: '/products/2', path: '/products/0' }]);
    expect(tracker.arrayChanges('/products')).toEqual({ added: [], removed: [], updated: [], reordered: true });
    form.controls.products.removeAt(2);
    form.controls.products.at(1).controls.quantity.setValue(7);
    form.controls.products.push(row(105, 5));
    expect(tracker.arrayChanges('/products')).toEqual({
      added: [{ id: 105, quantity: 5 }],
      removed: [{ id: 102, quantity: 2 }],
      updated: [{ key: 101, changes: { quantity: 7 } }],
      reordered: true,
    });
    expect(codeOf(() => trackForm(form).arrayChanges('/products'))).toBe('NFP011');
  });

  it('reports duplicate and missing keys, by path and without values', () => {
    const form = order([101, 1], [102, 2]);
    const tracker = trackForm(form, keyed);
    form.controls.products.push(row(101, 777));
    expect(errorOf(() => tracker.jsonPatch())).toMatchObject({ code: 'NFP005', path: '/products/2' });
    expect(tracker.hasChanges()).toBe(true);
    form.controls.products.at(2).controls.id.setValue(null);
    const error = errorOf(() => tracker.patch());
    expect(error).toMatchObject({ code: 'NFP006', path: '/products/2' });
    expect(error.message).toContain('allowNewWithoutKey');
    expect(error.message).not.toMatch(/777|101/);

    const fallback = trackForm(order([1, 1], [1, 2]), { arrays: { '/products': { strategy: 'keyed', key: 'id', onKeyConflict: 'replace' } } });
    expect(fallback.hasChanges()).toBe(false);
    const f = order([1, 1]);
    const t = trackForm(f, { arrays: { '/products': { strategy: 'keyed', key: 'id', onKeyConflict: 'replace' } } });
    f.controls.products.push(row(1, 2));
    expect(t.jsonPatch()).toEqual([{ op: 'replace', path: '/products', value: [{ id: 1, quantity: 1 }, { id: 1, quantity: 2 }] }]);
  });

  it('accepts several new rows whose id the server creates', () => {
    const form = order([101, 1]);
    const tracker = trackForm(form, { arrays: { '/products': { strategy: 'keyed', key: 'id', allowNewWithoutKey: true } } });
    form.controls.products.push(row(null, 5));
    form.controls.products.insert(0, row(null, 6));
    expect(tracker.jsonPatch()).toEqual([
      { op: 'add', path: '/products/0', value: { id: null, quantity: 6 } },
      { op: 'add', path: '/products/2', value: { id: null, quantity: 5 } },
    ]);
    tracker.commit();
    form.controls.products.at(0).controls.quantity.setValue(1);
    const error = errorOf(() => tracker.jsonPatch()); // the baseline now has rows without an id
    expect(error).toMatchObject({ code: 'NFP006', path: '/products/0' });
    expect(error.message).toContain('rebase()');
  });
});

describe('disabled controls', () => {
  it('keep their baseline value, without deletions or additions', () => {
    const form = customer();
    form.controls.email.disable();
    const tracker = trackForm(form);
    form.controls.email.setValue('new@example.com');
    form.controls.age.setValue(26);
    form.controls.age.disable();
    form.controls.address.disable();
    form.controls.address.controls.city.setValue('Salem');
    expect(tracker.jsonPatch()).toEqual([]);
    form.controls.email.enable();
    form.controls.address.enable();
    expect(tracker.patch()).toEqual({ email: 'new@example.com', address: { city: 'Salem' } });
    form.disable();
    expect(tracker.hasChanges()).toBe(false);
  });

  it('are compared like the others with include', () => {
    const form = customer();
    const tracker = trackForm(form, { disabledControls: 'include' });
    form.disable();
    form.controls.age.setValue(26);
    expect(tracker.patch()).toEqual({ age: 26 });
  });

  it('are not confused with removed controls', () => {
    const form = new FormGroup<Record<string, AbstractControl>>({ a: nn(1), b: nn(2), group: new FormGroup({ x: nn(1) }) });
    const tracker = trackForm(form);
    form.controls['a']!.disable();
    form.controls['group']!.disable();
    form.removeControl('b'); // now everything left is disabled, and so is the form
    expect(form.disabled).toBe(true);
    expect(tracker.jsonPatch()).toEqual([{ op: 'remove', path: '/b' }]);
  });

  it('leaves new disabled controls out', () => {
    const form = new FormGroup<Record<string, AbstractControl>>({ a: nn(1) });
    const tracker = trackForm(form);
    form.addControl('b', new FormControl({ value: 2, disabled: true }));
    form.addControl('c', new FormGroup({ d: new FormControl({ value: 2, disabled: true }) }));
    form.addControl('e', new FormGroup({ f: nn(1), g: new FormControl({ value: 2, disabled: true }) }));
    expect(tracker.patch()).toEqual({ e: { f: 1 } });
  });

  const totals = (...rows: [number, number, number][]) =>
    new FormGroup({ rows: new FormArray(rows.map(([id, q, t]) => new FormGroup({ id: nn(id), q: nn(q), total: new FormControl({ value: t, disabled: true }, { nonNullable: true }) }))) });

  it('inside arrays: keeps all positions, and refuses to guess which row keeps which value', () => {
    const form = totals([1, 1, 10], [2, 2, 20]);
    const tracker = trackForm(form);
    form.controls.rows.at(0).controls.q.setValue(5);
    expect(tracker.patch()).toEqual({ rows: [{ id: 1, q: 5, total: 10 }, { id: 2, q: 2, total: 20 }] });
    form.controls.rows.at(0).controls.q.setValue(1);
    form.controls.rows.removeAt(0);
    const error = errorOf(() => tracker.patch()); // row 0 has id 2 now, but would get total 10
    expect(error).toMatchObject({ code: 'NFP017', path: '/rows' });
    expect(tracker.hasChanges()).toBe(true);
    expect(codeOf(() => tracker.commit())).toBe('NFP017');
  });

  it('inside keyed arrays: finds the right baseline value', () => {
    const form = totals([1, 1, 10], [2, 2, 20]);
    const tracker = trackForm(form, { arrays: { '/rows': { strategy: 'keyed', key: 'id' } } });
    form.controls.rows.removeAt(0);
    form.controls.rows.at(0).controls.q.setValue(3);
    form.controls.rows.at(0).controls.total.setValue(99);
    expect(tracker.patch()).toEqual({ rows: [{ id: 2, q: 3, total: 20 }] });
    expect(tracker.jsonPatch()).toEqual([{ op: 'remove', path: '/rows/0' }, { op: 'replace', path: '/rows/0/q', value: 3 }]);
  });

  it('as array items: keep their place, and cannot be added', () => {
    const form = new FormGroup({ tags: new FormArray([nn('a'), nn('b'), nn('c')]) });
    const tracker = trackForm(form, { arrayStrategy: 'index' });
    form.controls.tags.at(1).setValue('B');
    form.controls.tags.at(1).disable();
    form.controls.tags.at(2).setValue('C');
    expect(tracker.patch()).toEqual({ tags: ['a', 'b', 'C'] });
    form.controls.tags.at(1).setValue('b');
    form.controls.tags.push(new FormControl({ value: 'x', disabled: true }, { nonNullable: true }));
    expect(errorOf(() => tracker.patch())).toMatchObject({ code: 'NFP017', path: '/tags/3' });
    form.controls.tags.disable();
    expect(tracker.hasChanges()).toBe(false);
  });

  it('a swap of a disabled and an enabled item is refused, not guessed', () => {
    const form = new FormGroup({ tags: new FormArray([nn(0), nn(1)]) });
    const tracker = trackForm(form);
    form.controls.tags.setValue([1, 0]);
    form.controls.tags.at(1).disable();
    expect(codeOf(() => tracker.patch())).toBe('NFP017');
  });

  it('works for a single control and a root FormArray', () => {
    const single = nn('x');
    const s = trackForm(single);
    single.setValue('y');
    single.disable();
    expect(s.hasChanges()).toBe(false);
    const list = new FormArray([nn(1)]);
    const l = trackForm(list);
    list.push(nn(2));
    list.disable();
    expect(l.jsonPatch()).toEqual([]);
  });
});

describe('include and exclude', () => {
  it('filters by path, with exclude first', () => {
    const form = customer();
    const tracker = trackForm(form, { include: ['/name', '/address'], exclude: ['/address/country'] });
    form.setValue({ id: 1, name: 'n', email: 'e', age: 1, address: { city: 'c', country: 'x', location: { lat: 1, lon: 2 } } });
    expect(tracker.patch()).toEqual({ name: 'n', address: { city: 'c', location: { lat: 1, lon: 2 } } });
    expect(tracker.getTarget()).toMatchObject({ id: 101, address: { country: 'India' } });
    expect(trackForm(form, { exclude: [''] }).hasChanges()).toBe(false);
  });

  it('includes a nested field without its siblings', () => {
    const form = customer();
    const tracker = trackForm(form, { include: ['/address/location/lat'] });
    form.patchValue({ name: 'x', address: { city: 'c', location: { lat: 1, lon: 2 } } });
    expect(tracker.jsonPatch()).toEqual([{ op: 'replace', path: '/address/location/lat', value: 1 }]);
  });

  it('never deletes an excluded field together with its parent', () => {
    const form = new FormGroup<Record<string, AbstractControl>>({ billing: new FormGroup({ accountId: nn(7), city: nn('x') }), profile: new FormControl({ bio: 'b', secret: 's' }) });
    const tracker = trackForm(form, { exclude: ['/billing/accountId', '/profile/secret'] });
    form.controls['profile']!.setValue({ bio: 'new' }); // the excluded member is missing: not a deletion
    expect(tracker.patch()).toEqual({ profile: { bio: 'new' } });
    for (const change of [() => form.removeControl('billing'), () => form.setControl('billing', nn('text')), () => form.setControl('billing', nn([1]))]) {
      change();
      for (const generate of [() => tracker.jsonPatch(), () => tracker.mergePatch()]) {
        expect(errorOf(generate)).toMatchObject({ code: 'NFP017', path: '/billing/accountId' });
      }
    }
    expect(JSON.stringify(tracker.changes())).not.toContain('accountId');
  });

  it('never exposes excluded values in a whole-array replacement', () => {
    const form = order([101, 1], [102, 2]);
    const tracker = trackForm(form, { exclude: ['/products/*/id'] });
    form.controls.products.at(0).controls.id.setValue(55);
    expect(tracker.hasChanges()).toBe(false);
    form.controls.products.at(0).controls.id.setValue(101);
    form.controls.products.at(1).controls.quantity.setValue(9);
    const error = errorOf(() => tracker.patch());
    expect(error).toMatchObject({ code: 'NFP017', path: '/products/0/id' });
    expect(codeOf(() => tracker.jsonPatch())).toBe('NFP017');
    const indexed = trackForm(form, { exclude: ['/products/*/id'], arrayStrategy: 'index' });
    form.controls.products.at(1).controls.quantity.setValue(10);
    expect(indexed.jsonPatch()).toEqual([{ op: 'replace', path: '/products/1/quantity', value: 10 }]);
    form.controls.products.push(row(103, 1));
    expect(indexed.jsonPatch()).toContainEqual({ op: 'add', path: '/products/2', value: { quantity: 1 } });
    form.controls.products.removeAt(0);
    form.controls.products.removeAt(0);
    expect(codeOf(() => indexed.jsonPatch())).toBe('NFP017'); // which row is this?
  });

  it('omitFromSnapshot never stores the value', () => {
    const form = new FormGroup({ name: nn('a'), password: nn('hunter2'), file: new FormControl<unknown>(new Map()) });
    const tracker = trackForm(form, { omitFromSnapshot: ['/password', '/file'] });
    form.patchValue({ name: 'b', password: 'changed' });
    expect(tracker.patch()).toEqual({ name: 'b' });
    expect(tracker.getBaseline()).toEqual({ name: 'a' });
    expect(tracker.getCurrent()).toEqual({ name: 'b' });
    expect(tracker.restoreValues().skipped).toEqual([{ path: '/password', reason: 'not-in-snapshot' }, { path: '/file', reason: 'not-in-snapshot' }]);
    expect(form.value.password).toBe('changed');
    const rows = new FormGroup({ rows: new FormArray([new FormGroup({ a: nn(1), pin: nn(1) })]) });
    const t = trackForm(rows, { omitFromSnapshot: ['/rows/*/pin'] });
    rows.controls.rows.at(0).controls.a.setValue(2);
    expect(codeOf(() => t.patch())).toBe('NFP017');
    expect(codeOf(() => trackForm(rows, { omitFromSnapshot: ['/rows/*'] }))).toBe('NFP011');
  });
});

describe('normalize, equal and atomic', () => {
  const email = { '/email': { normalize: (v: string) => v.trim().toLowerCase() } };

  it('compares and sends the normalized value, and leaves the form alone', () => {
    const form = customer();
    form.controls.email.setValue('John@Example.com ');
    const tracker = trackForm(form, { fields: email });
    form.controls.email.setValue(' JOHN@example.com');
    expect(tracker.hasChanges()).toBe(false);
    form.controls.email.setValue(' New@X.com');
    expect(tracker.patch()).toEqual({ email: 'new@x.com' });
    expect(form.value.email).toBe(' New@X.com');
    tracker.commit();
    expect([tracker.hasChanges(), tracker.getBaseline().email]).toEqual([false, 'new@x.com']);
  });

  it('converts dates, and explains what to do without a conversion', () => {
    const born = new Date(Date.UTC(2000, 0, 2));
    const form = new FormGroup({ born: new FormControl<Date | null>(born) });
    const error = errorOf(() => trackForm(form));
    expect(error).toMatchObject({ code: 'NFP001', path: '/born' });
    expect(error.message).toContain('normalize');
    const tracker = trackForm(form, { fields: { '/born': { normalize: (d: Date | null) => d?.toISOString() ?? null } } });
    born.setUTCFullYear(2001); // the baseline must not follow the live Date
    expect(tracker.patch()).toEqual({ born: '2001-01-02T00:00:00.000Z' });
  });

  it('ignores differences that equal() accepts, also after commit', () => {
    const form = new FormGroup({ price: nn(10), other: nn(1) });
    const tracker = trackForm(form, { fields: { '/price': { equal: (a: number, b: number) => Math.abs(a - b) < 0.01 } } });
    form.setValue({ price: 10.005, other: 2 });
    expect(tracker.patch()).toEqual({ other: 2 });
    tracker.commit();
    form.controls.price.setValue(10.012); // drift adds up against the baseline, not the last value
    expect(tracker.patch()).toEqual({ price: 10.012 });
  });

  it('reports failing callbacks with their cause', () => {
    const boom = new Error('boom');
    const fail = () => {
      throw boom;
    };
    expect(errorOf(() => trackForm(customer(), { fields: { '/email': { normalize: fail } } }))).toMatchObject({ code: 'NFP010', path: '/email', cause: boom });
    expect(codeOf(() => trackForm(customer(), { fields: { '/address': { normalize: (v: unknown) => v } } }))).toBe('NFP011');
    expect(codeOf(() => trackForm(customer(), { fields: { '/email': { normalize: () => new Date() } } }))).toBe('NFP001');
    const form = customer();
    const tracker = trackForm(form, { fields: { '/age': { equal: fail } } });
    form.controls.age.setValue(1);
    expect(codeOf(() => tracker.patch())).toBe('NFP010');
  });

  it('sends atomic groups whole', () => {
    const form = customer();
    const tracker = trackForm(form, { fields: { '/address/location': { atomic: true } } });
    form.controls.address.controls.location.controls.lat.setValue(1);
    expect(tracker.patch()).toEqual({ address: { location: { lat: 1, lon: 80.27 } } });
    expect(tracker.jsonPatch()).toEqual([{ op: 'replace', path: '/address/location', value: { lat: 1, lon: 80.27 } }]);
    expect(tracker.mergePatch()).toEqual({ address: { location: { lat: 1 } } }); // whole or not, the result is the same
  });
});

it('changes nothing in the form while reading it', () => {
  const form = new FormGroup({ a: new FormControl('', Validators.required) });
  const events: unknown[] = [];
  form.events.subscribe((e) => events.push(e));
  const tracker = trackForm(form);
  tracker.patch();
  tracker.changes();
  tracker.commit();
  expect([events, form.touched, form.dirty, form.status]).toEqual([[], false, false, 'INVALID']);
});
