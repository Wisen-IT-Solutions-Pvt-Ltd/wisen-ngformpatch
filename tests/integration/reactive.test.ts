import { Component, EnvironmentInjector, createEnvironmentInjector, effect, inject, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, type AbstractControl } from '@angular/forms';
import { createApplication } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';
import { definePatchConfig, provideFormPatch, trackForm } from 'wisen-ngformpatch';
import { codeOf } from '../helpers';

const nn = <T>(value: T) => new FormControl(value, { nonNullable: true });
const setup = () => {
  const form = new FormGroup({ a: nn(1), g: new FormGroup({ b: nn(1) }) });
  return { form, tracker: trackForm(form) };
};

describe('signals and observables', () => {
  it('follow the events of the form; silent changes need refresh()', () => {
    const { form, tracker } = setup();
    const read = () => [tracker.hasChangesSignal(), tracker.changeCountSignal(), tracker.changedPathsSignal()];
    expect(read()).toEqual([false, 0, []]);
    form.controls.g.controls.b.setValue(2);
    expect(read()).toEqual([true, 1, ['/g/b']]);
    form.controls.g.controls.b.disable();
    expect(read()).toEqual([false, 0, []]);
    form.controls.g.controls.b.enable();
    expect(tracker.changedPathsSignal()).toEqual(['/g/b']);
    form.controls.a.setValue(5, { emitEvent: false });
    form.controls.g.controls.b.setValue(1, { emitEvent: false });
    expect(tracker.changedPathsSignal()).toEqual(['/g/b']); // no event, so no update
    expect(tracker.changedPaths()).toEqual(['/a']); // fresh queries are not
    tracker.refresh();
    expect(tracker.changesSignal()).toEqual(tracker.changes());
    tracker.commit();
    expect(read()).toEqual([false, 0, []]);
  });

  it('subscribe once, on first use, at the root', () => {
    const { form } = setup();
    const tracker = trackForm(form);
    tracker.patch();
    expect(isObserved(form)).toBe(false);
    tracker.hasChangesSignal();
    tracker.changesSignal();
    const sub = tracker.changes$.subscribe();
    expect(isObserved(form)).toBe(true);
    sub.unsubscribe();
    tracker.destroy();
    expect(isObserved(form)).toBe(false);
  });

  it('observables emit the current state, then real differences only, then complete', () => {
    const { form, tracker } = setup();
    const dirty: boolean[] = [];
    const counts: number[] = [];
    let completed = 0;
    tracker.hasChanges$.subscribe({ next: (v) => dirty.push(v), complete: () => completed++ });
    tracker.changes$.subscribe({ next: (c) => counts.push(c.length), complete: () => completed++ });
    form.controls.a.setValue(2);
    form.controls.a.setValue(3);
    form.controls.a.setValue(1);
    form.controls.a.setValue(1);
    tracker.destroy();
    expect([dirty, counts, completed]).toEqual([[false, true, false], [0, 1, 1, 0], 2]);
  });

  it('report errors as state: a template must not break', () => {
    const form = new FormGroup({ a: new FormControl<unknown>(1) });
    const tracker = trackForm(form);
    expect(tracker.errorSignal()).toBeNull();
    form.controls.a.setValue(new Set());
    expect(tracker.errorSignal()?.code).toBe('NFP001');
    expect([tracker.hasChangesSignal(), tracker.changesSignal()]).toEqual([true, []]);
    form.controls.a.setValue(1);
    expect([tracker.errorSignal(), tracker.hasChangesSignal()]).toEqual([null, false]);
    const rows = new FormGroup({ r: new FormArray([nn(1)]) });
    const ambiguous = trackForm(rows);
    rows.controls.r.push(new FormControl({ value: 1, disabled: true }, { nonNullable: true }));
    expect([ambiguous.errorSignal()?.code, ambiguous.hasChangesSignal()]).toEqual(['NFP017', true]);
  });

  it('do not notify when an event changes no value', () => {
    const { form, tracker } = setup();
    let runs = 0;
    TestBed.runInInjectionContext(() => effect(() => void (tracker.changesSignal(), runs++)));
    TestBed.tick();
    form.updateValueAndValidity();
    form.controls.a.setValue(1);
    TestBed.tick();
    expect(runs).toBe(1);
    form.controls.a.setValue(2);
    TestBed.tick();
    expect(runs).toBe(2);
  });
});

const isObserved = (control: AbstractControl): boolean => (control as unknown as { _events: { observed: boolean } })._events.observed;

describe('in components', () => {
  @Component({
    selector: 'app-editor',
    imports: [ReactiveFormsModule],
    template: `<form [formGroup]="form"><input formControlName="name" /></form><button [disabled]="!tracker.hasChangesSignal()">Save</button><i>{{ tracker.changeCountSignal() }}</i>`,
  })
  class Editor {
    readonly form = new FormGroup({ name: nn('John'), age: nn(1) });
    readonly tracker = trackForm(this.form);
  }

  it('updates a zoneless template from user input and from code', async () => {
    const fixture = TestBed.createComponent(Editor);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector('button')!;
    expect(button.disabled).toBe(true);
    const input = element.querySelector('input')!;
    input.value = 'David';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect([button.disabled, element.querySelector('i')!.textContent]).toEqual([false, '1']);
    fixture.componentInstance.form.patchValue({ name: 'John', age: 2 });
    await fixture.whenStable();
    expect(element.querySelector('i')!.textContent).toBe('1');
    fixture.componentInstance.tracker.commit();
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
  });

  it('is destroyed with the component', () => {
    const fixture = TestBed.createComponent(Editor);
    fixture.detectChanges();
    const { form, tracker } = fixture.componentInstance;
    const submission = tracker.prepare({ format: 'partial' });
    expect([tracker.destroyed, isObserved(form)]).toEqual([false, true]);
    fixture.destroy();
    expect(tracker.destroyed).toBe(true);
    for (const use of [() => tracker.patch(), () => tracker.commit(), () => tracker.accept(submission), () => tracker.getCurrent(), () => tracker.restoreValues()]) {
      expect(codeOf(use)).toBe('NFP016');
    }
    expect(tracker.canAccept(submission)).toBe(false);
    expect(() => (tracker.destroy(), tracker.refresh(), tracker.hasChangesSignal())).not.toThrow();
  });
});

describe('provideFormPatch', () => {
  const disabledForm = () => {
    const form = new FormGroup({ a: nn(1), b: nn(1) });
    form.controls.a.disable();
    return form;
  };
  const edited = (form: ReturnType<typeof disabledForm>, tracker: { changedPaths(): readonly string[] }) => {
    form.controls.a.setValue(2);
    return tracker.changedPaths();
  };

  it('precedence: tracker, then route, then application, then library', () => {
    TestBed.configureTestingModule({ providers: [provideFormPatch({ disabledControls: 'include', maxDepth: 1 })] });
    const app = TestBed.inject(EnvironmentInjector);
    const route = createEnvironmentInjector([provideFormPatch({ maxDepth: 5 })], app);
    const deep = () => new FormGroup({ a: new FormGroup({ b: nn(1) }) });
    const f1 = disabledForm();
    expect(edited(f1, TestBed.runInInjectionContext(() => trackForm(f1)))).toEqual(['/a']);
    const f2 = disabledForm();
    expect(edited(f2, trackForm(f2, { injector: app, disabledControls: 'exclude' }))).toEqual([]);
    const f3 = disabledForm();
    expect(edited(f3, trackForm(f3, { injector: route }))).toEqual(['/a']); // inherited from the application
    expect(codeOf(() => trackForm(deep(), { injector: app }))).toBe('NFP009');
    expect(trackForm(deep(), { injector: route }).hasChanges()).toBe(false);
    const f4 = disabledForm();
    expect(edited(f4, trackForm(f4))).toEqual([]); // no context, no global state
  });

  it('keeps applications apart', async () => {
    const make = (disabledControls: 'include' | 'exclude') => createApplication({ providers: [provideZonelessChangeDetection(), provideFormPatch({ disabledControls })] });
    const [one, two] = await Promise.all([make('include'), make('exclude')]);
    const [f1, f2] = [disabledForm(), disabledForm()];
    expect([edited(f1, trackForm(f1, { injector: one.injector })), edited(f2, trackForm(f2, { injector: two.injector }))]).toEqual([['/a'], []]);
    one.destroy();
    two.destroy();
  });

  it('explicit undefined does not hide a default', () => {
    TestBed.configureTestingModule({ providers: [provideFormPatch({ maxDepth: 1 })] });
    const config = { maxDepth: undefined } as object;
    expect(codeOf(() => TestBed.runInInjectionContext(() => (inject(EnvironmentInjector), trackForm(new FormGroup({ a: new FormGroup({ b: nn(1) }) }), config))))).toBe('NFP009');
  });
});

describe('configuration', () => {
  it('is checked early, wherever it is written', () => {
    const wrong: [object, string][] = [
      [{ excludes: ['/a'] }, 'NFP011'],
      [{ exclude: 'a' }, 'NFP011'],
      [{ exclude: ['a'] }, 'NFP004'],
      [{ exclude: ['/a~2'] }, 'NFP004'],
      [{ exclude: ['/__proto__/x'] }, 'NFP015'],
      [{ include: [] }, 'NFP011'],
      [{ disabledControls: 'skip' }, 'NFP011'],
      [{ captureBaseline: 'later' }, 'NFP011'],
      [{ captureBaseline: 'manual', baseline: {} }, 'NFP011'],
      [{ maxDepth: 0 }, 'NFP011'],
      [{ maxNodes: 1.5 }, 'NFP011'],
      [{ arrayStrategy: 'keyed' }, 'NFP011'],
      [{ arrays: { '/a': {} } }, 'NFP011'],
      [{ arrays: { '/a': { strategy: 'keyed' } } }, 'NFP011'],
      [{ arrays: { '/a': { strategy: 'index', key: 'id' } } }, 'NFP011'],
      [{ arrays: { '/a': { strategy: 'keyed', key: 'id' } }, exclude: ['/a/0/b'] }, 'NFP011'],
      [{ fields: { '/a': { normalise: () => 1 } } }, 'NFP011'],
      [{ fields: { '/a': { normalize: 'trim' } } }, 'NFP011'],
      [{ requireValid: 'yes' }, 'NFP011'],
    ];
    for (const [config, code] of wrong) {
      expect([config, codeOf(() => trackForm(nn(1), config))]).toEqual([config, code]);
      expect(codeOf(() => definePatchConfig(config))).toBe(code);
      expect(codeOf(() => provideFormPatch(config))).toBe(code);
    }
  });

  it('can be shared by several forms and is not affected by later edits', () => {
    const exclude = ['/id'];
    const config = definePatchConfig({ exclude, fields: { '/email': { normalize: (v: string) => v.trim() } } });
    expect(Object.isFrozen(config)).toBe(true);
    const one = new FormGroup({ id: nn(1), email: nn('a') });
    const two = new FormGroup({ id: nn(1), email: nn('b'), x: nn(1) });
    const trackers = [trackForm(one, config), trackForm(two, config)];
    exclude.length = 0;
    one.setValue({ id: 2, email: ' a ' });
    two.setValue({ id: 2, email: ' c ', x: 1 });
    expect(trackers.map((t) => t.patch())).toEqual([{}, { email: 'c' }]);
  });
});
