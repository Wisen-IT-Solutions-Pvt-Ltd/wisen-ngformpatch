import { FormArray, FormControl, FormGroup, Validators, type AbstractControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { trackForm } from 'wisen-ngformpatch';
import { codeOf, errorOf } from '../helpers';

const nn = <T>(value: T) => new FormControl(value, { nonNullable: true });
const person = () => new FormGroup({ name: nn('John'), age: nn(25), address: new FormGroup({ city: nn('Chennai') }) });

describe('baseline', () => {
  it('is independent of live values and of returned copies', () => {
    const tags = ['a'];
    const form = new FormGroup({ meta: nn({ tags }) });
    const tracker = trackForm(form);
    tags.push('b');
    expect(tracker.patch()).toEqual({ meta: { tags: ['a', 'b'] } });
    tracker.getBaseline().meta.tags.push('x');
    (tracker.patch().meta as { tags: string[] }).tags.push('y');
    expect(tracker.getBaseline()).toEqual({ meta: { tags: ['a'] } });
    expect(tracker.getCurrent()).toEqual({ meta: { tags: ['a', 'b'] } });
  });

  it('can be explicit, and ignores fields without a control', () => {
    const form = person();
    const saved = { name: 'Jon', age: 25, address: { city: 'Chennai', geo: 1 }, version: 3 };
    const tracker = trackForm(form, { baseline: saved });
    expect(tracker.jsonPatch()).toEqual([{ op: 'replace', path: '/name', value: 'John' }]);
    const strict = trackForm(form, { baseline: saved, unknownBaselineFields: 'track' });
    expect(strict.jsonPatch()).toContainEqual({ op: 'remove', path: '/version' });
    expect(errorOf(() => trackForm(form, { baseline: { ...saved, age: NaN } }))).toMatchObject({ code: 'NFP003', path: '/age' });
  });

  it('can be captured later', () => {
    const form = person();
    const tracker = trackForm(form, { captureBaseline: 'manual' });
    for (const query of [() => tracker.patch(), () => tracker.hasChanges(), () => tracker.getBaseline(), () => tracker.restoreValues(), () => tracker.prepare({ format: 'partial' })]) {
      expect(codeOf(query)).toBe('NFP018');
    }
    expect([tracker.hasChangesSignal(), tracker.errorSignal()]).toEqual([false, null]);
    form.patchValue({ name: 'Server' });
    tracker.commit();
    expect([tracker.hasChanges(), tracker.getBaseline().name]).toEqual([false, 'Server']);
    const other = trackForm(form, { captureBaseline: 'manual' });
    other.rebase({ name: 'X', age: 25, address: { city: 'Chennai' } });
    expect(other.patch()).toEqual({ name: 'Server' });
  });

  it('commit takes over what could be sent, and keeps the baseline of the rest', () => {
    const form = person();
    const tracker = trackForm(form, { exclude: ['/age'] });
    form.patchValue({ name: 'A', age: 99 });
    form.controls.address.controls.city.setValue('Salem');
    form.controls.address.controls.city.disable();
    const revision = tracker.baselineRevision;
    tracker.commit();
    expect(tracker.getBaseline()).toEqual({ name: 'A', age: 25, address: { city: 'Chennai' } });
    expect(tracker.baselineRevision).toBe(revision + 1);
    tracker.commit();
    expect(tracker.baselineRevision).toBe(revision + 1); // nothing changed
    form.controls.address.controls.city.enable();
    expect(tracker.patch()).toEqual({ address: { city: 'Salem' } });
  });

  it('rebase changes the baseline only, and keeps a pending removal', () => {
    const form = new FormGroup<Record<string, AbstractControl>>({ a: nn(1), b: nn(2), rows: new FormArray([new FormGroup({ x: nn(1) }), new FormGroup({ x: nn(2) })]) });
    const tracker = trackForm(form);
    form.removeControl('b');
    tracker.rebase({ a: 5, b: 2, rows: [{ x: 1, rowVersion: 1 }, { x: 2, rowVersion: 1 }, { x: 3, rowVersion: 1 }], extra: true });
    expect(form.getRawValue()).toEqual({ a: 1, rows: [{ x: 1 }, { x: 2 }] });
    expect(tracker.getBaseline()).toEqual({ a: 5, b: 2, rows: [{ x: 1 }, { x: 2 }, { x: 3 }] });
    expect(tracker.jsonPatch()).toEqual([
      { op: 'remove', path: '/b' },
      { op: 'replace', path: '/a', value: 1 },
      { op: 'replace', path: '/rows', value: [{ x: 1 }, { x: 2 }] },
    ]);
  });

  it('several trackers on one form are independent', () => {
    const form = person();
    const a = trackForm(form);
    const b = trackForm(form, { exclude: ['/name'] });
    form.controls.name.setValue('X');
    a.commit();
    form.controls.age.setValue(1);
    expect([a.patch(), b.patch()]).toEqual([{ age: 1 }, { age: 1 }]);
    a.destroy();
    expect(b.hasChanges()).toBe(true);
  });
});

describe('restoreValues', () => {
  it('writes values into the same controls and leaves their state alone', () => {
    const form = person();
    const validator = Validators.minLength(2);
    form.controls.name.addValidators(validator);
    const { name } = form.controls;
    const tracker = trackForm(form);
    form.patchValue({ name: 'David', address: { city: 'Salem' } });
    form.controls.age.disable();
    name.markAsDirty();
    name.markAsTouched();
    let events = 0;
    form.controls.age.valueChanges.subscribe(() => events++);
    const result = tracker.restoreValues();
    expect(result).toEqual({ restored: ['/name', '/address/city'], skipped: [], complete: true });
    expect(form.getRawValue()).toEqual({ name: 'John', age: 25, address: { city: 'Chennai' } });
    expect(form.controls.name).toBe(name);
    expect([name.hasValidator(validator), name.dirty, name.touched, form.controls.age.disabled, events]).toEqual([true, true, true, true, 0]);
    expect(tracker.restoreValues({ markPristine: true, markUntouched: true }).restored).toEqual([]);
    expect([form.dirty, form.touched]).toEqual([false, false]);
  });

  it('restores disabled and excluded controls too', () => {
    const form = person();
    const tracker = trackForm(form, { exclude: ['/age'] });
    form.controls.age.setValue(1);
    form.controls.name.setValue('x');
    form.controls.name.disable();
    expect(tracker.restoreValues().restored).toEqual(['/name', '/age']);
  });

  it('restores selected paths, silently if wanted', () => {
    const form = person();
    const tracker = trackForm(form);
    form.patchValue({ name: 'David', address: { city: 'Salem' } });
    expect(tracker.hasChangesSignal()).toBe(true);
    let events = 0;
    form.valueChanges.subscribe(() => events++);
    const result = tracker.restoreValues({ paths: ['/address/city', '/nope', '/name/x'], emitEvent: false });
    expect(result.restored).toEqual(['/address/city']);
    expect(result.skipped).toEqual([{ path: '/name', reason: 'incompatible' }, { path: '/nope', reason: 'missing-control' }]);
    expect(events).toBe(0);
    expect(tracker.changedPathsSignal()).toEqual(['/name']); // the reactive state follows
    expect(codeOf(() => tracker.restoreValues({ paths: ['name'] }))).toBe('NFP004');
    expect(tracker.restoreValues({ paths: [''] }).complete).toBe(true);
  });

  it('reports structural differences instead of guessing', () => {
    const rows = () => new FormArray([nn(1), nn(2)]);
    const form = new FormGroup<Record<string, AbstractControl>>({ a: nn(1), b: nn(2), rows: rows(), g: nn('text') });
    const tracker = trackForm(form);
    form.removeControl('b');
    form.addControl('c', nn(3));
    (form.controls['rows'] as FormArray).push(nn(3));
    form.setControl('g', new FormGroup({ x: nn(1) }));
    expect(tracker.restoreValues().skipped).toEqual([
      { path: '/rows', reason: 'array-length' },
      { path: '/c', reason: 'no-baseline' },
      { path: '/g', reason: 'incompatible' },
      { path: '/b', reason: 'missing-control' },
    ]);
    expect(form.controls['c']!.value).toBe(3);
    expect(form.controls['rows']!.value).toEqual([1, 2, 3]);
  });

  it('rebuilds structure with factories', () => {
    const row = (v: { id: number; q: number }) => new FormGroup({ id: nn(v.id), q: nn(v.q) }, Validators.required);
    const form = new FormGroup<Record<string, AbstractControl>>({ rows: new FormArray([row({ id: 1, q: 1 }), row({ id: 2, q: 2 })]), note: nn('n') });
    const tracker = trackForm(form);
    const before = form.getRawValue() as object;
    const array = form.controls['rows'] as FormArray;
    const factories = { '/rows/*': row, '/note': (v: string) => nn(v) };
    array.clear();
    form.removeControl('note');
    expect(tracker.restoreValues({ factories })).toEqual({ restored: ['/rows/0', '/rows/1', '/note'], skipped: [], complete: true });
    expect(form.getRawValue()).toEqual(before);
    array.push(row({ id: 3, q: 3 }));
    array.at(0).setValue({ id: 9, q: 9 });
    expect(tracker.restoreValues({ factories }).complete).toBe(true);
    expect(form.getRawValue()).toEqual(before);
    expect(tracker.hasChanges()).toBe(false);
  });

  it('uses restore() for fields with converted values', () => {
    const normalize = (d: Date | null) => d?.toISOString() ?? null;
    const form = new FormGroup({ at: new FormControl<Date | null>(new Date(0)) });
    const plain = trackForm(form, { fields: { '/at': { normalize } } });
    const full = trackForm(form, { fields: { '/at': { normalize, restore: (s: string | null) => (s === null ? null : new Date(s)) } } });
    form.controls.at.setValue(new Date(5));
    expect(plain.restoreValues().skipped).toEqual([{ path: '/at', reason: 'needs-restore' }]);
    expect(form.value.at).toEqual(new Date(5));
    expect(full.restoreValues().complete).toBe(true);
    expect(form.value.at).toEqual(new Date(0));
  });

  it('replaces a value that cannot be read', () => {
    const form = new FormGroup({ a: new FormControl<unknown>(1) });
    const tracker = trackForm(form);
    form.controls.a.setValue(new Map());
    expect(codeOf(() => tracker.patch())).toBe('NFP001');
    expect(tracker.restoreValues().restored).toEqual(['/a']);
    expect(form.value.a).toBe(1);
  });
});
