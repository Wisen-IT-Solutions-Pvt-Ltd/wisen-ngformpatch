# wisen-ngformpatch 0.1.0

**Send only what changed.** The first release of a library that turns the edits in an Angular form into a correct PATCH request.

```bash
npm install wisen-ngformpatch
```

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form);
form.controls.age.setValue(26);
tracker.patch(); // { age: 26 }
```

## Highlights

- **Three formats:** [partial JSON](partial-json.md), [JSON Patch](json-patch.md) and [JSON Merge Patch](json-merge-patch.md).
- **Values, not flags:** a field that was edited and then set back is not a change.
- **[Safe submissions](safe-submissions.md):** edits made during a request stay unsaved.
- **[`FormArray` by key](form-array.md):** added, removed, edited and moved rows.
- **[Server answers](server-reconciliation.md):** new server values go into fields the user has not edited, and conflicts are reported.
- **[Unsaved changes](unsaved-changes.md):** a route guard that asks only when something really changed.

## Requirements

Angular 20, 21 or 22 with `@angular/forms`. `@angular/router` is needed only for the route guard. Signal Forms need Angular 21 or later.

## Before you start

- Ask which PATCH format your backend accepts. Not every backend supports every format.
- Excluding a field in the browser is not access control. [Security](security.md)
- Read the [limitations](limitations.md).

This is a 0.x release: a minor version can contain breaking changes, which the changelog will list.
