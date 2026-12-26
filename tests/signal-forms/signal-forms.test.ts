// Runs in the Angular 21+ projects of scripts/compatibility.mjs only: the
// workspace itself uses Angular 20, which has no Signal Forms.
import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { disabled, form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';
import { trackSignalForm } from 'wisen-ngformpatch/signals';

describe('Angular Signal Forms', () => {
  it('tracks the model of a real form, field writes included', () => {
    const model = signal({ name: 'John', age: 25, address: { city: 'Chennai' } });
    const injector = TestBed.inject(Injector);
    const customer = form(model, (path) => disabled(path.age), { injector });
    const tracker = trackSignalForm(model, { injector });
    customer.address.city().value.set('Salem');
    expect(tracker.changedPathsSignal()).toEqual(['/address/city']);
    expect(tracker.patch()).toEqual({ address: { city: 'Salem' } });
    model.update((v) => ({ ...v, age: 26 }));
    expect(tracker.hasChanged('/age')).toBe(true); // field state is unknown to the tracker, as documented
    tracker.accept(tracker.prepare({ format: 'merge-patch' }));
    customer.name().value.set('x');
    tracker.restoreValues();
    expect([customer.name().value(), customer.address.city().value()]).toEqual(['John', 'Salem']);
  });
});
