import type { AbstractControl } from '@angular/forms';
import { FormSource } from './form-source';
import type { FormPatchConfig, FormPatchTracker } from './models';
import { Tracker } from './tracker';

/** The raw value type of a control. */
export type FormValue<C extends AbstractControl> = ReturnType<C['getRawValue']>;

/**
 * Compares a form with an independent baseline and generates update payloads.
 *
 * Works anywhere. Inside an injection context, or with `config.injector`, the
 * tracker uses the `provideFormPatch()` defaults and is destroyed with its owner.
 */
export function trackForm<C extends AbstractControl>(form: C, config: FormPatchConfig<NoInfer<FormValue<C>>> = {}): FormPatchTracker<FormValue<C>> {
  return new Tracker<FormValue<C>>((resolved, settings) => new FormSource(form, settings, resolved.disabledControls !== 'include'), config as FormPatchConfig);
}
