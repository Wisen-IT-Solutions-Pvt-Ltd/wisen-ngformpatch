# Normalization

`normalize` converts a control value to its API value. The same function is applied to the baseline and to the current value:

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, {
  fields: {
    '/email': { normalize: (value: string) => value.trim().toLowerCase() },
    '/middleName': { normalize: (value: string | null) => value?.trim() || null },
  },
});

form.controls.email.setValue(' JOHN@example.com ');
tracker.hasChanges(); // false, if the baseline was john@example.com
```

- **Payloads contain the normalized value.** So do `getBaseline()`, `getCurrent()` and `changes()`.
- The form is not changed. `normalize` must not change the value it receives either.
- The result must be JSON. Otherwise NFP001 is thrown.
- If the function throws, you get NFP010 with the original error as `cause`.
- It works on the value of one control, or on a path inside such a value. On a `FormGroup` or `FormArray` it throws NFP011.
- A baseline or server value passes through it as well, so accept the server's format too.

## Dates

A `Date` is rejected (NFP001) until you say what it means: a point in time or a calendar day.

```typescript
import { definePatchConfig } from 'wisen-ngformpatch';

definePatchConfig({
  fields: {
    '/dateOfBirth': {
      normalize: (value: Date | string | null) => (value instanceof Date ? value.toISOString().slice(0, 10) : value),
      restore: (value: string | null) => (value === null ? null : new Date(value)),
    },
  },
});
```

`toISOString()` uses UTC. For a local calendar day, format the local year, month and day.

## Restore

`restore` is the way back, used by `restoreValues()` and `updateForm`. Without it:

- A control that held a Date or another object is skipped with the reason `needs-restore`.
- Any other control gets the normalized value.

The library learns that a field holds such objects when it reads one. If the control was always `null` and the baseline came from the server, it cannot know; give such fields a `restore` function.

## Supported values

| Value | Default |
|---|---|
| Strings, finite numbers, booleans, `null`, plain objects, arrays | supported; `-0` becomes `0` |
| `undefined` | NFP001, or left out with `undefinedPolicy: 'omit'`; never in arrays |
| `NaN`, `Infinity`, `BigInt`, symbols, functions | NFP001 |
| `Date`, `File`, `Blob`, `Map`, `Set`, class instances | NFP001 |
| Getters, symbol keys | NFP001; getters and `toJSON()` are never called |
| Cycles | NFP002 |

Upload files separately. Multipart requests are outside the scope of this library.
