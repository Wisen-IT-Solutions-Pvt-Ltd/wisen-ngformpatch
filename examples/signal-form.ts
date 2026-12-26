import { computed, signal } from '@angular/core';
import { trackSignalForm } from 'wisen-ngformpatch/signals';

/** `model` is the signal you pass to `form(model)` of `@angular/forms/signals` (Angular 21 or later). */
export function createProfileEditor() {
  const model = signal({ name: 'John', age: 25 });
  const tracker = trackSignalForm(model);
  return { model, tracker, canSave: computed(() => tracker.hasChangesSignal()) };
}
