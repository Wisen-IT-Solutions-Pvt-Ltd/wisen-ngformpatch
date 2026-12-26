# Nested forms

Groups can be nested to any depth up to `maxDepth` (32). Only the changed leaves are sent, in their structure:

```typescript
form.controls.address.controls.city.setValue('Bangalore');
tracker.patch();                       // { address: { city: 'Bangalore' } }
tracker.changedPaths();                // ['/address/city']
tracker.hasChanged('/address');        // true: something below it changed
tracker.hasChanged('/address/country'); // false
```

## Controls that come and go

`addControl()`, `removeControl()`, `setControl()` and `FormRecord` are compared by structure:

- An added control is an `add` operation or a new member.
- A removed control is a `remove` operation, `null` in a merge patch, and an error (NFP008) in partial JSON.
- A disabled control is **not** a removed control; see [disabled controls](disabled-controls.md).

## Object values in one control

A `FormControl` may hold an object, for example from a custom component. Its members are compared like nested fields: property order and object identity do not matter. `atomic: true` sends such an object as a whole.

## Values Angular does not have yet

With `updateOn: 'blur'` or `'submit'`, text in an input is not part of the form until the event happens. The tracker sees what the form contains.

## Depth

Exceeding `maxDepth` throws NFP009. Nothing is cut off.
