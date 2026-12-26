# Partial JSON

`tracker.patch()` returns the changed fields in their original structure:

```typescript
form.patchValue({ age: 26, address: { city: 'Bangalore' } });
tracker.patch(); // { age: 26, address: { city: 'Bangalore' } }
```

- `null`, `false`, `0`, `''` and `[]` are values and are sent.
- Arrays are always complete.
- An unchanged form gives `{}`. If the root is a `FormArray` or a single control, you get its value, because `{}` would mean something else. Check `hasChanges()`.

## It is a convention, not a standard

Nothing in HTTP says how a server applies `{ "address": { "city": "Bangalore" } }`. Many merge recursively. Some replace `address`, and `country` is gone. Ask, or test it.

For objects the server replaces, use `atomic`. The object is then sent whole when anything inside it changes:

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, { fields: { '/address': { atomic: true } } });
form.controls.address.controls.city.setValue('Salem');
tracker.patch(); // { address: { city: 'Salem', country: 'India' } }
```

## Removed properties

Partial JSON cannot say "this property is gone": `undefined` disappears in `JSON.stringify`. So a removed control throws NFP008. Use [JSON Patch](json-patch.md), or set `partialDeletion: 'null'` if your backend deletes on `null`.

## Fields the server always needs

```typescript
const submission = tracker.prepare({ format: 'partial', alwaysInclude: ['/id'] });
```

These fields are added when there is something to send. An excluded path may be listed too: this is an explicit decision.

## Types

The return type is `PatchPayload<T>`: all members optional, arrays complete. If `normalize` changes a type, say so: `tracker.patch<CustomerUpdate>()`.
