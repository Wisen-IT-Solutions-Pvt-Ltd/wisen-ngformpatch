# Disabled controls

Angular leaves disabled controls out of `form.value`. Comparing two such values would report a field as deleted when it becomes disabled, and as added when it is enabled. The tracker reads every control and its status instead.

| `disabledControls` | Effect |
|---|---|
| `'exclude'` (default) | A disabled control keeps its baseline value. Its changes are neither sent nor counted |
| `'include'` | Disabled controls are compared like all others |

```typescript
form.controls.age.setValue(26);
form.controls.age.disable();
tracker.hasChanges(); // false
form.controls.age.enable();
tracker.patch();      // { age: 26 }
```

- A control that is removed is still a removal, also when everything else in its group is disabled.
- A new control that is disabled is left out.
- `commit()` does not take over changes of disabled controls.

## Inside arrays

Items are never filtered out, because that would shift the others. A disabled item or field keeps its place and its baseline value. In a whole-array replacement, this baseline value is sent.

A common case is a disabled, calculated column:

```typescript
import { trackForm } from 'wisen-ngformpatch';

trackForm(form, { arrays: { '/products': { strategy: 'keyed', key: 'id' } } }); // or:
trackForm(form, { disabledControls: 'include' });
```

Without one of these, NFP017 is thrown when rows changed **and** disabled values differ from the baseline at the same position. The first row may have been deleted, or its total may have been recalculated: positions cannot tell, and a guess could attach the total of one row to another.

A new item that is disabled itself also throws NFP017. A `FormArray` that is disabled as a whole is unchanged by definition. Angular reports an array as disabled when all its items are, so removals from such an array are not seen.

## Disabled forms

If the whole form is disabled, there are no changes. `prepare({ requireValid: true })` refuses it, because Angular does not validate disabled forms.
