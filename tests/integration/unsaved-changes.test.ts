import { Component, DOCUMENT, EnvironmentInjector, Injectable, createEnvironmentInjector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { trackForm } from 'wisen-ngformpatch';
import { createUnsavedChangesGuard, warnBeforeUnload } from 'wisen-ngformpatch/router';

@Injectable({ providedIn: 'root' })
class Dialog {
  answer = false;
  asked = 0;
}

@Component({ selector: 'app-edit', template: 'edit' })
class Edit {
  readonly form = new FormGroup({ name: new FormControl<unknown>('John') });
  readonly tracker = trackForm(this.form);
}
@Component({ selector: 'app-home', template: 'home' })
class Home {}

describe('createUnsavedChangesGuard', () => {
  it('asks only for real differences, and runs next to other guards', async () => {
    let others = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'edit',
            component: Edit,
            canDeactivate: [
              createUnsavedChangesGuard<Edit>((c) => c.tracker, ({ component, nextState }) => {
                expect([component.form.value.name, nextState.url]).toEqual([component.form.value.name, '/home']);
                const dialog = inject(Dialog);
                dialog.asked++;
                return of(dialog.answer);
              }),
              () => (others++, true),
            ],
          },
          { path: 'home', component: Home },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const dialog = TestBed.inject(Dialog);
    const edit = await harness.navigateByUrl('/edit', Edit);
    edit.form.controls.name.setValue('x');
    expect([await router.navigateByUrl('/home'), router.url, dialog.asked]).toEqual([false, '/edit', 1]);
    edit.form.controls.name.setValue(new Map()); // cannot be compared: ask
    expect([await router.navigateByUrl('/home'), dialog.asked]).toEqual([false, 2]);
    edit.form.controls.name.setValue('John');
    edit.form.markAsDirty();
    expect([await router.navigateByUrl('/home'), dialog.asked]).toEqual([true, 2]);
    expect(others).toBeGreaterThan(0);

    const again = await harness.navigateByUrl('/edit', Edit);
    again.form.controls.name.setValue('y');
    dialog.answer = true;
    expect([await router.navigateByUrl('/home'), dialog.asked]).toEqual([true, 3]);
  });

  it('lets navigation pass without a component, tracker or living tracker', () => {
    const guard = createUnsavedChangesGuard<{ tracker?: { hasChanges(): boolean; destroyed?: boolean } } | null>((c) => c!.tracker, () => false);
    const run = (component: Parameters<typeof guard>[0]) => guard(component, null!, null!, null!);
    expect([run(null), run({}), run({ tracker: { hasChanges: () => true, destroyed: true } }), run({ tracker: { hasChanges: () => true } })]).toEqual([true, true, true, false]);
  });
});

describe('warnBeforeUnload', () => {
  const unload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('asks the browser to warn, until it is stopped or its owner is destroyed', () => {
    const form = new FormGroup({ a: new FormControl(1) });
    const tracker = trackForm(form);
    const owner = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    warnBeforeUnload(tracker, { injector: owner });
    expect(unload()).toBe(false);
    form.controls.a.setValue(2);
    expect(unload()).toBe(true);
    owner.destroy();
    expect(unload()).toBe(false);
    const stop = TestBed.runInInjectionContext(() => warnBeforeUnload(tracker));
    expect(unload()).toBe(true);
    stop();
    expect(unload()).toBe(false);
  });

  it('does nothing without a window', () => {
    const injector = createEnvironmentInjector([{ provide: DOCUMENT, useValue: { defaultView: null } }], TestBed.inject(EnvironmentInjector));
    expect(() => warnBeforeUnload({ hasChanges: () => true }, { injector })()).not.toThrow();
  });
});
