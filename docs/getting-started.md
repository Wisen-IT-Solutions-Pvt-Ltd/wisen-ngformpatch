# Getting started

## Install

```bash
npm install wisen-ngformpatch
```

Angular 20, 21 or 22 with `@angular/forms`. The router is needed only for `wisen-ngformpatch/router`.

## Track a form

```typescript
import { FormControl, FormGroup } from '@angular/forms';
import { trackForm } from 'wisen-ngformpatch';

const form = new FormGroup({
  name: new FormControl('John', { nonNullable: true }),
  age: new FormControl(25, { nonNullable: true }),
});
const tracker = trackForm(form); // copies the current value: the baseline

form.controls.age.setValue(26);
tracker.patch(); // { age: 26 }

form.controls.age.setValue(25);
tracker.patch(); // {}: back to the original value
```

`trackForm()` needs no provider and works anywhere. In an injection context, such as a component field, the tracker is destroyed together with its owner.

## Load, edit, save

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, { captureBaseline: 'manual', exclude: ['/id', '/updatedAt'] });

// 1. After loading
form.patchValue(serverData);
tracker.commit();

// 2. When the user saves
const submission = tracker.prepare({ format: 'json-patch' });
if (submission.hasChanges) {
  http
    .patch(url, submission.payload, { headers: { 'Content-Type': submission.contentType } })
    .subscribe(() => tracker.accept(submission));
}
```

Use `accept(submission)` after a request, not `commit()`. The user may have typed in the meantime; see [safe submissions](safe-submissions.md).

## Why not `form.dirty`?

`dirty` says that the user touched a control. It stays true when the old value is typed again, and it stays false when code changes the value. The tracker compares values with an independent copy, so neither case matters.

## Next

[Configuration](configuration.md) · [FormArray](form-array.md) · [Disabled controls](disabled-controls.md) · [Which format?](json-patch.md#which-format)
