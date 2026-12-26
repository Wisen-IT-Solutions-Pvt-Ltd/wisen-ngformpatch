import { inject, makeEnvironmentProviders, type EnvironmentProviders } from '@angular/core';
import { FORM_PATCH_DEFAULTS, checkConfig } from './config';
import type { FormPatchDefaults, FormPatchOptions } from './models';

/**
 * Defaults for every tracker created in this application or route. A route adds
 * to the defaults of the application; the options of a tracker win over both.
 */
export function provideFormPatch(defaults: FormPatchDefaults): EnvironmentProviders {
  checkConfig(defaults);
  return makeEnvironmentProviders([
    {
      provide: FORM_PATCH_DEFAULTS,
      useFactory: (): FormPatchDefaults => ({ ...inject(FORM_PATCH_DEFAULTS, { optional: true, skipSelf: true }), ...defaults }),
    },
  ]);
}

/**
 * Checks and freezes a configuration that several forms share. Mistakes are
 * reported where the configuration is written, not where it is first used.
 */
export function definePatchConfig(config: FormPatchOptions): FormPatchOptions {
  checkConfig(config);
  return Object.freeze({ ...config });
}
