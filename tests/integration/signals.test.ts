import { computed, effect, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { trackSignalForm } from 'wisen-ngformpatch/signals';
import { codeOf } from '../helpers';

const setup = (config = {}) => {
  const model = signal<{ name: string; age: number; address: { city: string; zip?: string }; tags: string[]; note?: string }>({ name: 'John', age: 25, address: { city: 'Chennai' }, tags: ['a', 'b'] });
  return { model, tracker: trackSignalForm(model, config) };
};

describe('trackSignalForm', () => {
  it('generates payloads from immutable updates', () => {
    const { model, tracker } = setup();
    model.update((v) => ({ ...v, age: 26, address: { ...v.address, city: 'Salem' } }));
    expect(tracker.patch()).toEqual({ age: 26, address: { city: 'Salem' } });
    expect(tracker.jsonPatch()).toHaveLength(2);
    const submission = tracker.prepare({ format: 'merge-patch' });
    model.update((v) => ({ ...v, age: 27 }));
    tracker.accept(submission);
    expect(tracker.patch()).toEqual({ age: 27 });
    tracker.accept(tracker.prepare({ format: 'partial' }), { response: 'partial', serverValue: { name: 'JOHN', unknown: 1 }, updateForm: true });
    expect(model()).toMatchObject({ name: 'JOHN', age: 27 });
    expect(tracker.getBaseline()).not.toHaveProperty('unknown');
  });

  it('is reactive without subscriptions or refresh()', () => {
    const { model, tracker } = setup();
    const canSave = computed(() => tracker.hasChangesSignal());
    const seen: boolean[] = [];
    TestBed.runInInjectionContext(() => effect(() => void seen.push(canSave())));
    TestBed.tick();
    model.update((v) => ({ ...v, name: 'x' }));
    TestBed.tick();
    model.update((v) => ({ ...v, name: 'John' }));
    TestBed.tick();
    tracker.rebase({ ...model(), age: 1 });
    TestBed.tick();
    expect(seen).toEqual([false, true, false, true]);
  });

  it('fresh queries do not register dependencies', () => {
    const { model, tracker } = setup();
    let runs = 0;
    const reader = computed(() => (runs++, tracker.changedPaths().length));
    reader();
    model.update((v) => ({ ...v, name: 'x' }));
    reader();
    expect(runs).toBe(1);
  });

  it('restores everything, or selected paths', () => {
    const { model, tracker } = setup({ omitFromSnapshot: ['/note'] });
    const before = model();
    model.set({ name: 'x', age: 1, address: { city: 'y', zip: '1' }, tags: ['a', 'z'], note: 'private' });
    expect(tracker.restoreValues({ paths: ['/address/zip', '/tags/1', '/nope'] })).toEqual({
      restored: ['/address/zip', '/tags/1'],
      skipped: [{ path: '/nope', reason: 'missing-control' }],
      complete: false,
    });
    expect(model()).toEqual({ name: 'x', age: 1, address: { city: 'y' }, tags: ['a', 'b'], note: 'private' });
    model.update((v) => ({ ...v, tags: ['only'] }));
    expect(tracker.restoreValues({ paths: ['/tags/0', '/name/x'] }).skipped).toEqual([{ path: '/name', reason: 'incompatible' }, { path: '/tags', reason: 'array-length' }]);
    expect(tracker.restoreValues().skipped).toEqual([{ path: '/note', reason: 'not-in-snapshot' }]);
    expect(model()).toEqual({ ...before, note: 'private' });
    const same = model();
    tracker.restoreValues({ paths: ['/name'] });
    expect(model()).toBe(same);
  });

  it('uses restore() for converted values, inside objects too', () => {
    const model = signal({ born: { at: new Date(0) } });
    const fields = { '/born/at': { normalize: (d: Date) => d.toISOString(), restore: (s: string) => new Date(s) } };
    const tracker = trackSignalForm(model, { fields });
    model.set({ born: { at: new Date(9) } });
    expect(tracker.patch()).toEqual({ born: { at: new Date(9).toISOString() } });
    expect(tracker.restoreValues().restored).toEqual(['/born/at']);
    expect(model().born.at).toEqual(new Date(0));
  });

  it('replaces a model that cannot be read', () => {
    const model = signal<{ a: unknown }>({ a: 1 });
    const tracker = trackSignalForm(model);
    model.set({ a: new Map() });
    expect(tracker.restoreValues().restored).toEqual(['']);
    expect(model()).toEqual({ a: 1 });
  });

  it('refuses options that need form state', () => {
    for (const name of ['disabledControls', 'requireValid', 'allowPending']) expect(codeOf(() => setup({ [name]: true }))).toBe('NFP011');
  });
});
