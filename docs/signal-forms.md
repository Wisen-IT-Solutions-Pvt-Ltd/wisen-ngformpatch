# Signal Forms

`trackSignalForm()` tracks a model signal. Angular's Signal Forms write to such a signal, so this works with them:

```typescript
import { signal } from '@angular/core';
import { trackSignalForm } from 'wisen-ngformpatch/signals';

const customerModel = signal({ name: 'John', age: 25 });
// const customerForm = form(customerModel);   from @angular/forms/signals
const tracker = trackSignalForm(customerModel);

customerModel.update((value) => ({ ...value, age: 26 }));
tracker.patch(); // { age: 26 }
```

The tracker has the methods of `trackForm()`. Its signals depend on the model directly, so there is no subscription and no `refresh()` for model changes. `changes$` and `hasChanges$` do not exist; use `toObservable(tracker.changesSignal)`.

`restoreValues()` sets the model. It can restore added and removed properties and arrays of any length, because a model is only data. If nothing differs, the signal is not written.

## What it does not know

The tracker sees the model, not the form. It does not know which fields are hidden, disabled or invalid:

- List fields that must not be sent in `exclude`.
- Check validity yourself before `prepare()`. The options `requireValid`, `allowPending` and `disabledControls` throw NFP011 here.

## Versions

| Angular | `trackSignalForm()` | `@angular/forms/signals` |
|---|---|---|
| 20 | works with any `signal()` | does not exist |
| 21 | tested with Signal Forms | experimental |
| 22 | tested with Signal Forms | available |

The library uses only native signals and never imports `@angular/forms/signals`. Update the model immutably, as with any signal.
