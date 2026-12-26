import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';
import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { FormPatchValidationError, trackForm } from 'wisen-ngformpatch';
import { applyJson, codeOf, errorOf } from '../helpers';

const nn = <T>(value: T) => new FormControl(value, { nonNullable: true });
const setup = (config = {}) => {
  const form = new FormGroup({ id: nn(101), name: nn('John'), age: nn(25), updatedAt: nn('t0'), tags: new FormArray([nn('a')]) });
  return { form, tracker: trackForm(form, { exclude: ['/id', '/updatedAt'], ...config }) };
};

describe('prepare', () => {
  it('returns an immutable description of the request', () => {
    const { form, tracker } = setup();
    form.controls.age.setValue(26);
    const formats = [
      ['partial', 'application/json', { age: 26 }],
      ['merge-patch', 'application/merge-patch+json', { age: 26 }],
      ['json-patch', 'application/json-patch+json', [{ op: 'replace', path: '/age', value: 26 }]],
    ] as const;
    const ids = formats.map(([format, contentType, payload]) => {
      const submission = tracker.prepare({ format });
      expect(submission).toMatchObject({ format, contentType, payload, hasChanges: true, baselineRevision: 0 });
      expect(Object.isFrozen(submission) && Object.isFrozen(submission.payload)).toBe(true);
      return submission.id;
    });
    expect(new Set(ids).size).toBe(3);
    form.controls.age.setValue(25);
    expect(tracker.prepare({ format: 'partial', alwaysInclude: ['/id'] })).toMatchObject({ hasChanges: false, payload: {} });
    expect(tracker.prepare({ format: 'json-patch', testPaths: ['/id'] })).toMatchObject({ hasChanges: false, payload: [] });
  });

  it('adds fields the server needs, although they did not change', () => {
    const form = new FormGroup({ id: nn(1), a: new FormGroup({ version: nn(3), city: nn('x') }), n: new FormControl<string | null>(null), rows: new FormArray([nn(1)]) });
    const tracker = trackForm(form, { exclude: ['/id'] });
    form.controls.a.controls.city.setValue('y');
    const always = (format: 'partial' | 'merge-patch', ...alwaysInclude: string[]) => tracker.prepare({ format, alwaysInclude }).payload;
    expect(always('partial', '/id', '/a/version', '/a/city', '/n')).toEqual({ id: 1, a: { city: 'y', version: 3 }, n: null });
    form.controls.a.controls.city.setValue('x');
    form.controls.rows.at(0).setValue(2);
    expect(always('merge-patch', '/a/version')).toEqual({ rows: [2], a: { version: 3 } });
    expect(codeOf(() => always('merge-patch', '/n'))).toBe('NFP007');
    expect(codeOf(() => always('partial', '/rows/0'))).toBe('NFP011');
    expect(codeOf(() => always('partial', ''))).toBe('NFP011');
    expect(codeOf(() => always('partial', '/nope'))).toBe('NFP012');
    // The excluded id in the payload was asked for; it does not become a change.
    expect(tracker.changedPaths()).toEqual(['/rows']);
  });

  it('puts test operations with the baseline values first', () => {
    const { form, tracker } = setup();
    form.controls.name.setValue('David');
    const { payload } = tracker.prepare({ format: 'json-patch', testPaths: ['/name', '/updatedAt'] });
    expect(payload).toEqual([
      { op: 'test', path: '/name', value: 'John' },
      { op: 'test', path: '/updatedAt', value: 't0' },
      { op: 'replace', path: '/name', value: 'David' },
    ]);
    expect(applyJson(tracker.getBaseline(), payload)).toMatchObject({ name: 'David' });
    expect(() => applyJson({ ...tracker.getBaseline(), updatedAt: 't1' }, payload)).toThrow(/Test operation failed/i);
    expect(codeOf(() => tracker.prepare({ format: 'json-patch', testPaths: ['/nope'] }))).toBe('NFP012');
  });

  it('rejects wrong options', () => {
    const { tracker } = setup();
    for (const options of [{}, { format: 'xml' }, { format: 'partial', testPaths: ['/id'] }, { format: 'json-patch', alwaysInclude: ['/id'] }, { format: 'partial', valid: true }]) {
      expect(codeOf(() => tracker.prepare(options as never))).toBe('NFP011');
    }
  });

  it('checks validity only on request, and never triggers it', () => {
    const answer = new Subject<null>();
    const form = new FormGroup({ a: new FormControl('x', { nonNullable: true, validators: Validators.required, asyncValidators: () => answer }) });
    const tracker = trackForm(form);
    const status = (options = {}): string => {
      const e = errorOf(() => tracker.prepare({ format: 'partial', requireValid: true, ...options }));
      expect(e).toBeInstanceOf(FormPatchValidationError);
      expect(e.code).toBe('NFP014');
      return (e as FormPatchValidationError).status;
    };
    expect(form.pending).toBe(true);
    expect(status()).toBe('PENDING');
    expect(tracker.prepare({ format: 'partial', requireValid: true, allowPending: true }).hasChanges).toBe(false);
    answer.next(null);
    answer.complete();
    expect(tracker.prepare({ format: 'partial', requireValid: true }).hasChanges).toBe(false);
    form.setValue({ a: '' });
    expect(status({ allowPending: true })).toBe('INVALID');
    expect(tracker.prepare({ format: 'partial' }).payload).toEqual({ a: '' });
    expect(form.touched).toBe(false);
    form.disable();
    expect(status()).toBe('DISABLED');
    const byDefault = trackForm(form, { requireValid: true });
    expect(codeOf(() => byDefault.prepare({ format: 'partial' }))).toBe('NFP014');
    expect(byDefault.prepare({ format: 'partial', requireValid: false }).hasChanges).toBe(false);
  });
});

describe('accept', () => {
  it('keeps edits made while the request was running', () => {
    const { form, tracker } = setup();
    form.controls.age.setValue(26);
    const submission = tracker.prepare({ format: 'json-patch' });
    form.patchValue({ age: 27, id: 5 });
    expect(tracker.accept(submission)).toEqual({ conflicts: [], serverChanges: [], updated: [] });
    expect(tracker.getBaseline()).toMatchObject({ age: 26, id: 101 }); // the excluded id was not sent
    expect(tracker.patch()).toEqual({ age: 27 });
    expect(form.value.age).toBe(27);
  });

  it('a failed request changes nothing', () => {
    const { form, tracker } = setup();
    form.controls.age.setValue(26);
    tracker.prepare({ format: 'partial' });
    expect([tracker.patch(), tracker.baselineRevision]).toEqual([{ age: 26 }, 0]);
  });

  it('refuses duplicate, stale, foreign and copied submissions', () => {
    const { form, tracker } = setup();
    form.controls.age.setValue(26);
    const first = tracker.prepare({ format: 'partial' });
    form.controls.age.setValue(27);
    const second = tracker.prepare({ format: 'partial' });
    expect([tracker.canAccept(first), tracker.canAccept(second)]).toEqual([true, true]);
    tracker.accept(second); // answers arrive out of order
    expect([tracker.canAccept(first), tracker.canAccept(second)]).toEqual([false, false]);
    expect(codeOf(() => tracker.accept(first))).toBe('NFP013');
    expect(codeOf(() => tracker.accept(second))).toBe('NFP020');
    expect(tracker.getBaseline().age).toBe(27);

    form.controls.age.setValue(28);
    const third = tracker.prepare({ format: 'partial' });
    const other = setup().tracker;
    expect(codeOf(() => other.accept(third))).toBe('NFP021');
    expect(codeOf(() => tracker.accept({ ...third }))).toBe('NFP021');
    tracker.rebase({ ...tracker.getBaseline(), name: 'Server' });
    expect(codeOf(() => tracker.accept(third))).toBe('NFP013');
  });

  it('an empty submission does not make others stale', () => {
    const { form, tracker } = setup();
    const empty = tracker.prepare({ format: 'partial' });
    form.controls.age.setValue(26);
    const real = tracker.prepare({ format: 'partial' });
    tracker.accept(empty);
    tracker.accept(real);
    expect(tracker.hasChanges()).toBe(false);
  });
});

describe('server reconciliation', () => {
  it('full answer: reports what the server changed and what conflicts', () => {
    const { form, tracker } = setup();
    form.patchValue({ name: ' david', age: 26 });
    const submission = tracker.prepare({ format: 'partial' });
    form.controls.age.setValue(27);
    const result = tracker.accept(submission, { response: 'full', serverValue: { id: 101, name: 'David', age: 30, updatedAt: 't1', tags: ['a'], _links: {} } });
    expect(result).toEqual({ conflicts: [{ path: '/age', submitted: 26, server: 30, current: 27 }], serverChanges: ['/name', '/updatedAt'], updated: [] });
    expect(form.getRawValue()).toMatchObject({ name: ' david', age: 27, updatedAt: 't0' });
    expect(tracker.getBaseline()).toEqual({ id: 101, name: 'David', age: 30, updatedAt: 't1', tags: ['a'] });
    expect(tracker.changedPaths()).toEqual(['/name', '/age']);
  });

  it('updateForm writes server values only where the user has not edited', () => {
    const { form, tracker } = setup();
    form.patchValue({ name: ' david', age: 26 });
    const submission = tracker.prepare({ format: 'partial' });
    form.controls.age.setValue(27);
    const result = tracker.accept(submission, { response: 'partial', serverValue: { name: 'David', age: 30, updatedAt: 't1', tags: ['a', 'b'] }, updateForm: true });
    expect(result).toMatchObject({ conflicts: [{ path: '/age' }], serverChanges: ['/tags'], updated: ['/name', '/updatedAt'] });
    expect(form.getRawValue()).toEqual({ id: 101, name: 'David', age: 27, updatedAt: 't1', tags: ['a'] });
    expect(tracker.getBaseline().id).toBe(101); // missing in a partial answer is not a deletion
    expect(tracker.patch()).toEqual({ age: 27, tags: ['a'] });
  });

  it('updateForm can add server-created rows with a factory', () => {
    const { form, tracker } = setup();
    form.controls.name.setValue('x');
    const submission = tracker.prepare({ format: 'partial' });
    const result = tracker.accept(submission, { response: 'partial', serverValue: { tags: ['a', 'b'] }, updateForm: true, factories: { '/tags/*': (v: string) => nn(v) } });
    expect(result.serverChanges).toEqual([]);
    expect(form.value.tags).toEqual(['a', 'b']);
    expect(tracker.hasChanges()).toBe(false);
  });

  it('a local edit that equals the server value is no conflict', () => {
    const { form, tracker } = setup();
    form.controls.age.setValue(26);
    const submission = tracker.prepare({ format: 'partial' });
    form.controls.name.setValue('Same');
    expect(tracker.accept(submission, { response: 'partial', serverValue: { name: 'Same' } })).toEqual({ conflicts: [], serverChanges: [], updated: [] });
    expect(tracker.hasChanges()).toBe(false);
  });

  it('needs to know what the answer is, and changes nothing when it is unusable', () => {
    const { form, tracker } = setup();
    form.controls.age.setValue(26);
    const submission = tracker.prepare({ format: 'partial' });
    expect(codeOf(() => tracker.accept(submission, { serverValue: {} }))).toBe('NFP011');
    expect(codeOf(() => tracker.accept(submission, { updateForm: true }))).toBe('NFP011');
    expect(codeOf(() => tracker.accept(submission, { serverValue: { age: 1n }, response: 'partial' }))).toBe('NFP003');
    expect([tracker.canAccept(submission), tracker.baselineRevision]).toEqual([true, 0]);
  });
});
