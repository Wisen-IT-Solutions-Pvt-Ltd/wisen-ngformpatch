# API reference

## `wisen-ngformpatch`

### `trackForm(form, config?)`

Returns a `FormPatchTracker`. `form` is any control: `FormGroup`, `FormArray`, `FormRecord` or `FormControl`, typed or untyped. See [configuration](configuration.md).

### `FormPatchTracker<T>`

Fresh queries read the form with every call.

| Member | Returns |
|---|---|
| `patch<P>()` | [Partial JSON](partial-json.md) |
| `jsonPatch()` | [RFC 6902](json-patch.md) operations |
| `mergePatch()` | [RFC 7396](json-merge-patch.md) document |
| `changes()` | Frozen list of `FormChange` |
| `changedPaths()`, `changeCount()` | Paths or number of these records |
| `hasChanges()` | Whether anything would be sent |
| `hasChanged(path)` | Whether the value at `path`, or anything below it, differs. Parents of a changed field count |
| `getChange(path)` | The `FormChange` for exactly this path, or `undefined` |
| `arrayChanges(path)` | [Summary](form-array.md#a-summary-for-custom-apis) of a keyed array |
| `getBaseline()`, `getCurrent()`, `getTarget()` | Mutable copies, normalized, with excluded fields |

[Baseline](baseline-management.md):

| Member | Effect |
|---|---|
| `commit()` | The effective target becomes the baseline |
| `rebase(value)` | `value` becomes the baseline |
| `restoreValues(options?)` | Writes the baseline into the form. Returns `RestoreResult` |
| `baselineRevision` | Number of the current baseline |

[Submissions](safe-submissions.md):

| Member | Effect |
|---|---|
| `prepare({ format, requireValid?, allowPending?, alwaysInclude?, testPaths? })` | Frozen `PreparedFormPatch` |
| `accept(submission, options?)` | What was submitted becomes the baseline. Returns [`AcceptResult`](server-reconciliation.md) |
| `canAccept(submission)` | Whether `accept()` would take it |

[Reactive state](unsaved-changes.md#reactive-state-and-silent-changes), updated by form events:

| Member | Type |
|---|---|
| `hasChangesSignal`, `changeCountSignal`, `changedPathsSignal`, `changesSignal` | `Signal` |
| `errorSignal` | `Signal<FormPatchError \| null>` |
| `changes$`, `hasChanges$` | `Observable`; emits the current state first |
| `refresh()` | Updates the state after silent changes |
| `destroy()`, `destroyed` | Ends the subscription and drops the snapshots |

### `FormChange`

```typescript
import type { FormChange } from 'wisen-ngformpatch';

const describe = (change: FormChange): string => {
  switch (change.kind) {
    case 'added':
      return `${change.path} is new`;
    case 'removed':
      return `${change.path} is gone`; // a path in the baseline
    case 'modified':
      return `${change.path} changed`; // previousValue, currentValue
    case 'moved':
      return `${change.from} moved to ${change.path}`; // keyed arrays only
  }
};
```

### Other exports

| Export | Purpose |
|---|---|
| `provideFormPatch(defaults)` | [Defaults](configuration.md#application-wide-defaults) for an application or route |
| `definePatchConfig(options)` | Checks and freezes a shared configuration |
| `FormPatchError` | `code`, `path`, `cause`; see [error codes](error-codes.md) |
| `FormPatchValidationError` | NFP014 with `status` |

Types: `FormPatchTracker`, `FormPatchConfig`, `FormPatchOptions`, `FormPatchDefaults`, `FormPatchFormat`, `FormPatchPayload`, `PrepareOptions`, `PreparedFormPatch`, `AcceptOptions`, `AcceptResult`, `SubmissionConflict`, `RestoreOptions`, `RestoreResult`, `RestoreSkipReason`, `FormValue`, `FormChange`, `ArrayChanges`, `ArrayDiffOptions`, `ArrayDiffStrategy`, `FieldPatchOptions`, `FormDocument`, `PatchPayload`, `JsonPatchOperation`, `JsonMergePatch`, `JsonValue`, `FormPatchErrorCode`.

## `wisen-ngformpatch/core`

Pure functions without Angular, for any two JSON-compatible values:

```typescript
import { createJsonPatch, createMergePatch, createPartialPatch, diffValues } from 'wisen-ngformpatch/core';

const previous = { name: 'John', age: 25 };
const current = { name: 'John', age: 26 };

createPartialPatch(previous, current); // { age: 26 }
createJsonPatch(previous, current);    // [{ op: 'replace', path: '/age', value: 26 }]
createMergePatch(previous, current);   // { age: 26 }
diffValues(previous, current);         // [{ kind: 'modified', path: '/age', … }]
```

All accept `DiffOptions` as the third argument: `include`, `exclude`, `omitFromSnapshot`, `fields`, `arrays`, `arrayStrategy`, `partialDeletion`, `undefinedPolicy`, `maxDepth`, `maxNodes`, `maxOperations`. `FormPatchError` and the types are exported here as well.

## `wisen-ngformpatch/signals`

`trackSignalForm(model, config?)`: see [Signal Forms](signal-forms.md).

## `wisen-ngformpatch/router`

`createUnsavedChangesGuard(select, confirm)` and `warnBeforeUnload(source, { injector }?)`: see [unsaved changes](unsaved-changes.md). `source` is anything with `hasChanges()`.
