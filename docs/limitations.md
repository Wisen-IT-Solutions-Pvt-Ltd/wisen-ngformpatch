# Limitations

- **The backend decides.** Not every server supports every format, and partial JSON has no standard semantics.
- **Merge Patch cannot store `null`** and cannot change single array items.
- **Patches are correct, not minimal.** For small forms, JSON Patch may be larger than the whole document.
- **One submission at a time.** Overlapping submissions are refused, not merged.
- **Conflicts are reported, not resolved.** Arrays are compared as a whole when a server answer is reconciled.
- **Snapshots contain no controls.** Removed controls and rows need factories to be restored.
- **Silent changes** (`emitEvent: false`, `onlySelf: true`) reach the signals only after `refresh()`. Fresh queries see them.
- **Uncommitted input** (`updateOn: 'blur'` or `'submit'`) is not in the form yet.
- **A `FormArray` in which every item is disabled** is treated as disabled, so removals from it are not seen.
- **Position is not identity.** With the `index` strategy and an unchanged length, swapping two rows is seen as editing both. An excluded value stays at its position. Use `keyed` for rows with an id.
- **Excluded array elements** (a path such as `/tags/0`) appear as `null` inside `changes()`.
- **A `*` in a configured path is always a wildcard**, also for a property with that name.
- **Field names** `__proto__`, `constructor` and `prototype` are refused.
- **`trackSignalForm()` knows the model only**, not hidden, disabled or invalid fields.
- **Types**: `normalize` and dynamic controls can change the document in ways the type does not show. `patch<YourType>()` lets you state the real type.

## Deferred

- Field mapping by schema. Until then, map both documents yourself: [custom-format.ts](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/blob/main/examples/custom-format.ts)
- Merging of conflicts, and overlapping submissions
- Signal Forms field state
- `copy` operations
- A visual diff component, schematics

## Not planned

Form rendering, schema validation, HTTP requests, retries, offline storage, history, telemetry and file uploads.
