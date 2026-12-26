# wisen-ngformpatch

**Send only what changed.**

[Documentation](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/) · [npm](https://www.npmjs.com/package/wisen-ngformpatch) · [GitHub](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch) · [Changelog](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/blob/main/CHANGELOG.md)

`wisen-ngformpatch` compares an Angular form with an independent copy of its saved value and generates the update: partial JSON, JSON Patch (RFC 6902) or JSON Merge Patch (RFC 7396). It works with typed Reactive Forms, nested groups and `FormArray`, and it knows what was really sent when the user keeps typing during a request.

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form);

form.patchValue({ age: 26, address: { city: 'Bangalore' } });

tracker.patch();      // { age: 26, address: { city: 'Bangalore' } }
tracker.jsonPatch();  // [{ op: 'replace', path: '/age', value: 26 }, { op: 'replace', path: '/address/city', … }]
tracker.mergePatch(); // { age: 26, address: { city: 'Bangalore' } }
```

## Contents

[The problem](#the-problem) · [Features](#features) · [Installation](#installation) · [Quick start](#quick-start) · [Which format](#which-format) · [Baseline](#baseline) · [Nested forms](#nested-forms) · [FormArray](#formarray) · [Excluded fields](#excluded-fields) · [Disabled controls](#disabled-controls) · [Normalization and equality](#normalization-and-equality) · [Safe submissions](#safe-submissions) · [Server answers](#server-answers) · [Unsaved changes](#unsaved-changes) · [Restore](#restore) · [Signal Forms](#signal-forms) · [Without Angular](#without-angular) · [SSR and zoneless](#ssr-and-zoneless) · [Compatibility](#angular-compatibility) · [Performance and size](#performance-and-size) · [API](#api-reference) · [Error codes](#error-codes) · [Security](#security) · [FAQ](#frequently-asked-questions) · [Known limitations](#known-limitations) · [Who uses it](#who-uses-it) · [License](#authors-and-license)

## The problem

```typescript
http.patch('/api/customers/101', form.getRawValue()).subscribe();
```

One field changed, and every field is sent. That overwrites what other people saved in the meantime, and it sends read-only fields back to the server.

`form.dirty` does not help. It stays true when the user types the old value again, and it stays false when code changes the value. Comparing `form.value` does not help either: disabled controls are missing from it, so they look deleted.

## Features

- **Real differences.** Values are compared, not flags. A reverted field is not a change; a silent `setValue()` is.
- **Three formats** with their real semantics. What a format cannot express is an error, never a wrong payload.
- **`FormArray`** compared as a whole, by position or by key, with correct positions and `move` operations.
- **Safe submissions.** `prepare()` and `accept()` mark as saved only what was sent.
- **Excluded and disabled fields** are neither sent nor deleted by accident.
- **Normalization and custom equality** for emails, dates, prices.
- **Signals and observables** for templates, with one lazy subscription.
- **Public Angular APIs only.** Zoneless, SSR, strict types. `tslib` is the only runtime dependency.

Additions for everyday work:

- **`testPaths`** adds JSON Patch `test` operations, so the server refuses a patch on outdated data.
- **`alwaysInclude`** sends an `id` or `version` along with the changes.
- **`atomic`** sends an object whole when the server replaces instead of merging.
- **`updateForm`** writes server-side changes into controls the user has not edited, and reports conflicts for the others.
- **`allowNewWithoutKey`** handles new rows whose id the server creates.
- **`warnBeforeUnload()`** and a route guard that ask only when something really changed.
- **`getTarget()`** gives the resulting document, for your own formats.

## Installation

```bash
npm install wisen-ngformpatch
```

Requires Angular 20, 21 or 22 with `@angular/forms`.

## Quick start

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, {
  captureBaseline: 'manual',     // nothing to compare with until the data is loaded
  exclude: ['/id', '/updatedAt'], // never sent
});

// After loading
form.patchValue(serverData);
tracker.commit();

// On save
const submission = tracker.prepare({ format: 'json-patch' });
if (submission.hasChanges) {
  http
    .patch(url, submission.payload, { headers: { 'Content-Type': submission.contentType } })
    .subscribe(() => tracker.accept(submission));
}
```

No provider is needed. In a component field, the tracker is destroyed with the component. A form that already contains its saved value needs no `captureBaseline`: `trackForm(form)` copies it.

In a template: `[disabled]="!tracker.hasChangesSignal()"`.

## Which format

| | Partial JSON | JSON Merge Patch | JSON Patch |
|---|---|---|---|
| Method | `patch()` | `mergePatch()` | `jsonPatch()` |
| Content type | `application/json` | `application/merge-patch+json` | `application/json-patch+json` |
| Standard | none | RFC 7396 | RFC 6902 |
| Set a property to `null` | yes | no: NFP007 | yes |
| Remove a property | no: NFP008 | yes | yes |
| Change one array item | whole array | whole array | yes |

- **Partial JSON** has no standard semantics. Check whether your backend merges nested objects or replaces them.
- **JSON Merge Patch** reads a `null` member as "delete". Storing `null` is impossible, and the library says so instead of deleting your data.
- **JSON Patch** operations depend on their order. Do not sort or filter them.

Not every backend supports every format. Details: [partial JSON](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/partial-json.html), [Merge Patch](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/json-merge-patch.html), [JSON Patch](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/json-patch.html).

## Baseline

The baseline is a frozen copy of the last saved state. It never follows the form by itself.

```typescript
tracker.commit();            // the current state is saved now
tracker.rebase(serverData);  // compare with this instead; the form is not touched
tracker.getBaseline();       // a copy
```

You can pass it, too: `trackForm(form, { baseline: serverData })`. Properties without a control are ignored, so that a `version` your form does not know is not reported as deleted.

## Nested forms

```typescript
form.controls.address.controls.city.setValue('Salem');

tracker.patch();                        // { address: { city: 'Salem' } }
tracker.changedPaths();                 // ['/address/city']
tracker.hasChanged('/address');         // true
tracker.getChange('/address/city');     // { kind: 'modified', path, previousValue, currentValue }
```

Added and removed controls, `FormRecord` and object values in one `FormControl` work the same way.

## FormArray

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, {
  arrays: { '/products': { strategy: 'keyed', key: 'id' } },
});

form.controls.products.removeAt(1);
form.controls.products.at(0).controls.quantity.setValue(3);
tracker.jsonPatch();
// [{ op: 'remove', path: '/products/1' }, { op: 'replace', path: '/products/0/quantity', value: 3 }]
```

| Strategy | Compares |
|---|---|
| `replace` (default) | the whole array |
| `index` | items at the same position |
| `keyed` | items with the same key; reordering gives `move` operations |

Duplicate or missing keys are errors. `tracker.arrayChanges('/products')` lists added, removed and updated items for APIs with their own commands. [More about FormArray](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/form-array.html)

## Excluded fields

```typescript
import { trackForm } from 'wisen-ngformpatch';

trackForm(form, { exclude: ['/id', '/address/country', '/products/*/id'] });
trackForm(form, { include: ['/name', '/address'] });
trackForm(form, { omitFromSnapshot: ['/password'] }); // not even copied
```

Paths are JSON Pointers; `*` stands for one segment. `exclude` wins over `include`. If an update would delete an excluded field together with its parent, you get NFP017.

## Disabled controls

By default, a disabled control keeps its saved value: it is neither sent nor reported as deleted. `disabledControls: 'include'` compares it like the others.

Rows with a disabled, calculated column need either that option or the `keyed` strategy. Otherwise positions cannot tell which row a value belongs to, and the library refuses to guess. [More about disabled controls](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/disabled-controls.html)

## Normalization and equality

```typescript
import { definePatchConfig } from 'wisen-ngformpatch';

const customerPatchConfig = definePatchConfig({
  fields: {
    '/email': { normalize: (value: string) => value.trim().toLowerCase() },
    '/dateOfBirth': {
      normalize: (value: Date | null) => value?.toISOString().slice(0, 10) ?? null,
      restore: (value: string | null) => (value === null ? null : new Date(value)),
    },
    '/price': { equal: (previous: number, current: number) => Math.abs(previous - current) < 0.01 },
  },
});
```

`normalize` applies to the baseline and to the current value, and payloads contain its result. The form is not changed. Dates and other objects are refused until you say how to convert them.

## Safe submissions

The user changes the age to 26 and saves. While the request is running, they type 27. Calling `commit()` afterwards would mark 27 as saved. `accept()` does not:

```typescript
const submission = tracker.prepare({ format: 'partial', requireValid: true, alwaysInclude: ['/id'] });

http.patch(url, submission.payload).subscribe(() => {
  tracker.accept(submission); // the baseline is 26, and 27 is still unsaved
});
```

If the request fails, do nothing. Submissions that are stale, foreign or already accepted are refused (NFP013, NFP021, NFP020). Send one request at a time. [More about safe submissions](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/safe-submissions.html)

## Server answers

```typescript
const submission = tracker.prepare({ format: 'partial' });

http.patch(url, submission.payload).subscribe((response) => {
  const { conflicts } = tracker.accept(submission, { serverValue: response, response: 'full', updateForm: true });
});
```

State whether the answer is the `full` resource or `partial`. Values the server changed are written into controls the user has not edited since. Where both changed something, the form keeps the user's value and the path is in `conflicts`. [More about reconciliation](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/server-reconciliation.html)

## Unsaved changes

```typescript
import type { FormPatchTracker } from 'wisen-ngformpatch';
import { createUnsavedChangesGuard } from 'wisen-ngformpatch/router';

const unsavedChangesGuard = createUnsavedChangesGuard(
  (component: { tracker: FormPatchTracker }) => component.tracker,
  () => window.confirm('Discard your changes?'), // or your own dialog: boolean, Promise or Observable
);
```

Use it in `canDeactivate`. `warnBeforeUnload(tracker)` does the same for closing the tab.

Signals: `hasChangesSignal`, `changeCountSignal`, `changedPathsSignal`, `changesSignal`, `errorSignal`. Observables: `hasChanges$`, `changes$`. They follow form events, so call `tracker.refresh()` after `setValue(…, { emitEvent: false })`. Methods such as `patch()` always read the form.

## Restore

```typescript
tracker.restoreValues();
tracker.restoreValues({ paths: ['/address'], markPristine: true });
tracker.restoreValues({ factories: { '/products/*': createRow } }); // rebuilds removed rows
```

Controls, validators and disabled state stay. A snapshot has no controls in it, so removed controls need a factory. What could not be restored is listed in the result.

## Signal Forms

```typescript
import { signal } from '@angular/core';
import { trackSignalForm } from 'wisen-ngformpatch/signals';

const model = signal({ name: 'John', age: 25 }); // the signal you pass to form(model)
const tracker = trackSignalForm(model);

model.update((value) => ({ ...value, age: 26 }));
tracker.patch(); // { age: 26 }
```

It tracks the model, so it does not know which fields are hidden, disabled or invalid. [More about Signal Forms](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/signal-forms.html)

## Without Angular

`wisen-ngformpatch/core` contains the pure functions `createPartialPatch`, `createJsonPatch`, `createMergePatch` and `diffValues`. It loads no Angular code.

## SSR and zoneless

There is no access to `window` or `document` (except in `warnBeforeUnload()`, through Angular's `DOCUMENT`), no Zone.js, and no global state. Tests cover zoneless components, two server renders at the same time, and hydration.

## Angular compatibility

| Angular | Tests | Production build |
|---|---|---|
| 20.3 | passed | passed |
| 21.2 | passed, with Signal Forms | passed |
| 22.3 | passed, with Signal Forms | passed |

The packed package is installed in a clean project for each version. TypeScript 5.9 and 6.0.

## Performance and size

Median times with real forms on an ordinary PC; [all numbers](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/performance.html):

| Form | `trackForm()` | `hasChanges()` | `patch()` | `jsonPatch()` |
|---|---|---|---|---|
| 100 fields | 0.0579 ms | 0.0897 ms | 0.107 ms | 0.126 ms |
| 1,000 fields | 0.623 ms | 1.59 ms | 1.89 ms | 1.95 ms |
| array, 1,000 rows, keyed | 1.79 ms | 3.87 ms | 5.02 ms | 4.46 ms |

| Added to a production build | gzip |
|---|---|
| `trackForm()` | 10.1 KB |
| Everything, all entry points | 11.0 KB |
| `core`: all four functions | 5.1 KB |
| `core`: `createPartialPatch()` only | 4.0 KB |

A patch is not always smaller: for a form with a few short fields, JSON Patch can be larger than the document.

## API reference

| `trackForm(form, config?)` returns | |
|---|---|
| `patch()`, `jsonPatch()`, `mergePatch()` | Payloads |
| `hasChanges()`, `changes()`, `changedPaths()`, `changeCount()`, `hasChanged(path)`, `getChange(path)`, `arrayChanges(path)` | Differences |
| `getBaseline()`, `getCurrent()`, `getTarget()` | Documents |
| `commit()`, `rebase(value)`, `restoreValues(options?)` | Baseline |
| `prepare(options)`, `canAccept(submission)`, `accept(submission, options?)` | Submissions |
| signals, observables, `refresh()`, `destroy()` | Reactive state |

Also exported: `provideFormPatch()` for application-wide defaults, `definePatchConfig()`, `FormPatchError`, `FormPatchValidationError`. Full list: [API reference](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/api-reference.html), [configuration](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/configuration.html).

## Error codes

Every error is a `FormPatchError` with a stable `code` and usually a `path`. Messages never contain form values.

| Code | Meaning | Code | Meaning |
|---|---|---|---|
| NFP001 | Unsupported form value | NFP012 | Incompatible form structure |
| NFP002 | Cyclic value | NFP013 | Stale submission |
| NFP003 | Invalid baseline | NFP014 | Form is invalid, pending or disabled |
| NFP004 | Invalid JSON Pointer | NFP015 | Unsafe property path |
| NFP005 | Duplicate array identifier | NFP016 | Tracker already destroyed |
| NFP006 | Missing array identifier | NFP017 | Exclusion policy conflict |
| NFP007 | Merge patch cannot store `null` | NFP018 | Baseline not initialized |
| NFP008 | Partial JSON cannot delete | NFP019 | Size limit exceeded |
| NFP009 | Maximum depth exceeded | NFP020 | Submission already accepted |
| NFP010 | `normalize` or `equal` failed | NFP021 | Unknown submission |
| NFP011 | Invalid configuration | | |

[What to do about each](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/error-codes.html)

## Security

Leaving a field out in the browser protects against mistakes, not against people. **The backend must check authorization, validate every field and accept only the fields a caller may change.**

The library sends, logs and stores nothing. It refuses `__proto__`, `constructor` and `prototype`, never calls getters or `toJSON()`, and has limits for depth, size and operations. [More about security](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/security.html)

## Frequently asked questions

**Does it send requests?** No. It prepares the payload and the content type; you use `HttpClient`.

**Does it replace Angular Forms?** No. It reads your existing form and changes it only in `restoreValues()` and `updateForm`.

**Why is a field in the patch although I did not touch it?** The baseline was taken before the form had its loaded value. Use `captureBaseline: 'manual'` and call `commit()` after loading.

**Why do I get NFP001 for a date?** JSON has no dates. Add a `normalize` function.

**Can I use field names of my API?** Map both documents and compare them with `core`: [example](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/blob/main/examples/custom-format.ts).

**Can two people edit the same record?** Use `testPaths`, or an ETag with `If-Match`: [example](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/blob/main/examples/customer-editor.ts).

## Known limitations

- Overlapping submissions are refused, not merged. Conflicts are reported, not resolved.
- Patches are correct, but not guaranteed to be minimal.
- Input that Angular has not taken over yet (`updateOn: 'blur'` or `'submit'`) is not seen.
- With the `index` strategy, swapping two rows is seen as editing both.
- When every item of a `FormArray` is disabled, removals from it are not seen.
- `trackSignalForm()` knows the model, not the field state.

Full list, with deferred features: [limitations](https://wisen-it-solutions-pvt-ltd.github.io/wisen-ngformpatch/limitations.html).

## Who uses it

Wisen IT Solutions uses wisen-ngformpatch in its <a href="https://www.javascripttrainingcourses.com/frontend/angular-training/" title="Angular Course">Angular Course</a>. Participants build a customer editor with Reactive Forms, look at the full object it sends for one changed field, and then send a patch instead, with a save button that survives edits during a slow request. The library's own types, which follow a form's structure down to its nested groups, are a worked example in our <a href="https://www.javascripttrainingcourses.com/typescript-course/" title="TypeScript Course">TypeScript Course</a>. More courses are on the <a href="https://www.javascripttrainingcourses.com/" title="JavaScript Training Courses by Wisen IT Solutions">Wisen IT Solutions home page</a>.

## Support

For bug reports or feature requests, open an issue on [GitHub](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/issues). Report security issues privately to [info@wisenitsolutions.com](mailto:info@wisenitsolutions.com). Please include your `wisen-ngformpatch` and Angular versions and the error code. Remove personal data from examples.

## Authors and license

Kannan Wisen (Kannan Subash) and Gym Prathap, [Wisen IT Solutions](https://www.javascripttrainingcourses.com/ "Wisen IT Solutions"), Chennai, India.

Released under the MIT License. See the `LICENSE` file.
