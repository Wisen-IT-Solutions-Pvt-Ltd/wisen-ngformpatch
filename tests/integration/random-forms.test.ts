import { FormArray, FormControl, FormGroup, type AbstractControl } from '@angular/forms';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { trackForm } from 'wisen-ngformpatch';
import type { FormPatchError } from 'wisen-ngformpatch/core';
import { applyJson, applyMerge, json } from '../helpers';

/** Builds real controls; `disable` decides for each control in turn. */
function build(value: unknown, disable: () => boolean): AbstractControl {
  let control: AbstractControl;
  if (Array.isArray(value)) control = new FormArray(value.map((v) => build(v, disable)));
  else if (value && typeof value === 'object') control = new FormGroup(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, build(v, disable)])));
  else control = new FormControl(value);
  if (disable()) control.disable();
  return control;
}

// Angular's FormGroup cannot hold a control named "toString".
const document = json.object.map((v) => JSON.parse(JSON.stringify(v).replaceAll('"toString"', '"t"')) as object);

it('any edit of any form: patches produce the target, disabled values stay, commit settles', () => {
  const counts = { patched: 0, refused: 0 };
  fc.assert(
    fc.property(document, document, fc.infiniteStream(fc.integer({ min: 0, max: 9 })), fc.constantFrom('replace' as const, 'index' as const), (before, after, dice, arrayStrategy) => {
      const disable = () => dice.next().value === 0;
      const form = build(before, () => false) as FormGroup<Record<string, AbstractControl>>;
      const tracker = trackForm(form, { arrayStrategy });
      const next = build(after, disable) as typeof form;
      for (const key of Object.keys(form.controls)) form.removeControl(key);
      for (const [key, control] of Object.entries(next.controls)) form.setControl(key, control);

      const baseline = tracker.getBaseline();
      let patch;
      try {
        patch = tracker.jsonPatch();
      } catch (e) {
        expect((e as FormPatchError).code).toBe('NFP017');
        expect(tracker.hasChanges()).toBe(true);
        counts.refused++;
        return;
      }
      const target = tracker.getTarget();
      expect(applyJson(baseline, patch)).toEqual(target);
      expect(tracker.hasChanges()).toBe(patch.length > 0);
      if (patch.length) counts.patched++;
      try {
        expect(applyMerge(baseline, tracker.mergePatch())).toEqual(target);
      } catch (e) {
        if ((e as FormPatchError).code !== 'NFP007') throw e;
      }
      // Top-level disabled controls keep their baseline value or stay out.
      for (const [key, control] of Object.entries(form.controls)) {
        if (control.disabled && !(control instanceof FormGroup)) expect((target as Record<string, unknown>)[key]).toEqual((baseline as Record<string, unknown>)[key]);
      }
      const submission = tracker.prepare({ format: 'json-patch' });
      tracker.accept(submission);
      expect(tracker.getBaseline()).toEqual(target);
      expect(tracker.jsonPatch()).toEqual([]);
      tracker.commit();
      expect(tracker.getBaseline()).toEqual(target);
    }),
    { numRuns: 800 },
  );
  expect(counts.patched).toBeGreaterThan(200);
  expect(counts.refused).toBeGreaterThan(0);
});
