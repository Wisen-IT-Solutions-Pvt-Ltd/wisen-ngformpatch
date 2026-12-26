# Error codes

All errors are `FormPatchError` with a stable `code`, usually a `path`, and sometimes a `cause`. Messages contain no form values.

```typescript
import { FormPatchError } from 'wisen-ngformpatch';

try {
  tracker.mergePatch();
} catch (error) {
  if (error instanceof FormPatchError && error.code === 'NFP007') tracker.jsonPatch();
  else throw error;
}
```

## NFP001
**Unsupported form value.** JSON cannot represent the value: `undefined`, `NaN`, a Date, a File, a class instance and so on. Convert it with [`normalize`](normalization.md), or leave it out with `omitFromSnapshot`.

## NFP002
**Cyclic value.** An object contains itself. The same object in two places is fine.

## NFP003
**Invalid baseline.** The value given to `baseline`, `rebase()` or `serverValue` cannot be used. `cause` has the reason.

## NFP004
**Invalid JSON Pointer.** Paths start with `/`. Write `~` as `~0` and `/` in a name as `~1`.

## NFP005
**Duplicate array identifier.** Two items of a keyed array have the same key. `path` is the second one.

## NFP006
**Missing array identifier.** An item has no key. For new rows, set `allowNewWithoutKey`. If the baseline has such rows, call `rebase()` with the ids from the server.

## NFP007
**Unrepresentable merge patch.** `null` would have to be stored, but in a merge patch it means "delete". Use JSON Patch.

## NFP008
**Unrepresentable partial deletion.** A property was removed. Use JSON Patch, or `partialDeletion: 'null'`.

## NFP009
**Maximum depth exceeded.** See `maxDepth`.

## NFP010
**Normalization failed.** Your `normalize` or `equal` function threw. See `cause`.

## NFP011
**Invalid configuration.** An unknown option, a wrong value or a combination that makes no sense.

## NFP012
**Incompatible form structure.** `alwaysInclude` or `testPaths` names a path without a value, or `arrayChanges()` cannot match the items.

## NFP013
**Stale submission.** The baseline changed after `prepare()`. Load the resource and call `rebase()`.

## NFP014
**Invalid form submission.** Thrown as `FormPatchValidationError` by `prepare({ requireValid: true })`. `status` is `INVALID`, `PENDING` or `DISABLED`.

## NFP015
**Unsafe property path.** A name is `__proto__`, `constructor` or `prototype`.

## NFP016
**Tracker already destroyed.** Often an answer that arrives after its component is gone. Use `takeUntilDestroyed()` or `canAccept()`.

## NFP017
**Exclusion policy conflict.** The update would delete an excluded field, or it is unclear which array item a disabled or excluded value belongs to. Use the `keyed` strategy. See [field filtering](field-filtering.md#when-exclusion-is-impossible) and [disabled controls](disabled-controls.md#inside-arrays).

## NFP018
**Baseline not initialized.** With `captureBaseline: 'manual'`, call `commit()` or `rebase()` first.

## NFP019
**Document size limit exceeded.** See `maxNodes` and `maxOperations`.

## NFP020
**Duplicate submission acceptance.** `accept()` was called twice with the same submission.

## NFP021
**Unknown submission.** The object was not created by `prepare()` of this tracker, or it is a copy.
