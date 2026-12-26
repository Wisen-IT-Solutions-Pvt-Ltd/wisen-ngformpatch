# Unsaved changes

```typescript
tracker.hasChanges();        // now
tracker.hasChangesSignal();  // for templates and computed()
```

## Route guard

```typescript
import type { Routes } from '@angular/router';
import type { FormPatchTracker } from 'wisen-ngformpatch';
import { createUnsavedChangesGuard } from 'wisen-ngformpatch/router';

class CustomerEditor {
  readonly tracker!: FormPatchTracker;
}

export const routes: Routes = [
  {
    path: 'customers/:id/edit',
    component: CustomerEditor,
    canDeactivate: [
      createUnsavedChangesGuard<CustomerEditor>(
        (component) => component.tracker,
        ({ nextState }) => window.confirm(`Leave for ${nextState.url} without saving?`),
      ),
    ],
  },
];
```

- The second argument is required: the library has no dialog of its own. It may return a boolean, a `UrlTree`, a Promise or an Observable.
- It runs in an injection context, so `inject(MyDialog)` works.
- It is called only when values really differ, or when they cannot be compared.
- Other guards on the route run as usual.

## Closing the tab

```typescript
import { Component } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { trackForm } from 'wisen-ngformpatch';
import { warnBeforeUnload } from 'wisen-ngformpatch/router';

@Component({ selector: 'app-editor', template: '' })
export class Editor {
  readonly form = new FormGroup({ name: new FormControl('') });
  readonly tracker = trackForm(this.form);

  constructor() {
    warnBeforeUnload(this.tracker);
  }
}
```

The browser shows its own text. The listener is removed with the component, or by the returned function. It does nothing on the server. No listener is registered unless you call this function.

## Reactive state and silent changes

The signals and the observables `changes$` and `hasChanges$` follow the events of the form. Changes with `emitEvent: false` or `onlySelf: true` send no event to the root. Methods such as `patch()` and `hasChanges()` read the form each time and see them anyway. For the reactive state, call:

```typescript
tracker.refresh();
```

The state is computed when it is read, not with every event. If the form contains something that cannot be compared, `errorSignal()` holds the error, `hasChangesSignal()` is true and `changesSignal()` is empty. A template does not break.
