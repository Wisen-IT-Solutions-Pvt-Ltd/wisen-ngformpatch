import { FormControl, FormGroup } from '@angular/forms';
import { trackForm } from 'wisen-ngformpatch';
import { createJsonPatch } from 'wisen-ngformpatch/core';

/** The API uses other names than the form. */
const toApi = (person: { firstName: string; lastName: string }) => ({ first_name: person.firstName, last_name: person.lastName });

export function createPersonEditor() {
  const form = new FormGroup({
    firstName: new FormControl('John', { nonNullable: true }),
    lastName: new FormControl('Smith', { nonNullable: true }),
  });
  const tracker = trackForm(form);
  return {
    form,
    tracker,
    /** Maps both documents, then compares them. `getTarget()` respects excluded and disabled fields. */
    apiPatch: () => createJsonPatch(toApi(tracker.getBaseline()), toApi(tracker.getTarget())),
  };
}
