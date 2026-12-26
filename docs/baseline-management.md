# Baseline management

The baseline is a frozen, independent copy of the last saved state. It changes only when you say so.

| Method | Baseline | Form |
|---|---|---|
| `commit()` | becomes the effective target: the baseline plus every change that may be sent | unchanged |
| `rebase(value)` | becomes `value` | unchanged |
| `accept(submission)` | becomes what was submitted | unchanged |
| `accept(submission, { serverValue, … })` | becomes the server's version | only with `updateForm: true` |
| `restoreValues()` | unchanged | gets the baseline values |

`baselineRevision` grows by one with every new baseline.

```typescript
form.controls.name.setValue('David');
tracker.commit();              // David is the saved name now

tracker.rebase(serverData);    // compare with this instead
tracker.getBaseline();         // a copy
```

## Excluded and disabled fields

- `commit()` and `accept()` keep the old baseline of excluded and disabled fields, because those changes were not sent. Enable such a field later, and the difference is still there.
- `rebase()` and server values take over all fields, excluded ones included.
- `restoreValues()` restores disabled and excluded controls too.

## Fields the form does not know

Servers return more than a form edits: versions, links, timestamps. By default, properties without a control are dropped from an explicit baseline. Otherwise JSON Patch would remove them from the resource. `unknownBaselineFields: 'track'` keeps them. A property that the previous baseline had is always kept, so a control you removed on purpose is still reported as removed.

A `FormControl` whose value is an object counts as one control: everything inside its value is kept.

## Restore

```typescript
tracker.restoreValues();
tracker.restoreValues({ paths: ['/address/city'], emitEvent: false, markPristine: true });
```

Controls keep their identity, validators and disabled state. Interaction state changes only with `markPristine` and `markUntouched`.

A snapshot holds values, not controls. It cannot know which validators a removed control had. Structural differences are therefore reported, not repaired:

```typescript
const result = tracker.restoreValues();
if (!result.complete) console.log(result.skipped); // [{ path: '/products', reason: 'array-length' }]
```

| Reason | Meaning |
|---|---|
| `missing-control` | The control was removed, and there is no factory |
| `no-baseline` | The control was added later; it is left alone |
| `array-length` | The array has another length, and there is no item factory |
| `not-in-snapshot` | `omitFromSnapshot` kept the value out |
| `needs-restore` | `normalize` converted a Date or another object, and there is no `restore` function |
| `incompatible` | Group, array and control do not match, or the path points into the value of one control |

With factories the structure is rebuilt:

```typescript
tracker.restoreValues({
  factories: { '/products/*': createRow, '/nickname': createNickname },
});
```

Array items are restored by position. After a reorder the values move between the existing row controls.

A field with `normalize` gets its normalized value back, because that is what the baseline holds. Use [`restore`](normalization.md#restore) to convert it.
