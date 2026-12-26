import { InjectionToken } from '@angular/core';
import { FormPatchError, ɵcheckOptions as checkOptions, ɵcompile as compile, type ɵSettings as Settings } from 'wisen-ngformpatch/core';
import type { FormPatchConfig, FormPatchDefaults } from './models';

export const FORM_PATCH_DEFAULTS = new InjectionToken<FormPatchDefaults>('wisen-ngformpatch defaults');

const CHOICES = {
  captureBaseline: ['immediate', 'manual'],
  disabledControls: ['include', 'exclude'],
  unknownBaselineFields: ['ignore', 'track'],
  requireValid: [true, false],
  allowPending: [true, false],
};
const NAMES = ['baseline', 'injector', ...Object.keys(CHOICES)];

/** Throws NFP004, NFP011 or NFP015 when the configuration has a mistake. */
export function checkConfig(config: FormPatchConfig): Settings {
  const settings = compile(config, NAMES);
  for (const [name, allowed] of Object.entries(CHOICES)) {
    const value = config[name as keyof typeof CHOICES];
    if (value !== undefined) checkOptions({ [name]: value }, [], { [name]: allowed });
  }
  if (config.baseline !== undefined && config.captureBaseline === 'manual') {
    throw new FormPatchError('NFP011', "baseline and captureBaseline: 'manual' exclude each other");
  }
  return settings;
}
