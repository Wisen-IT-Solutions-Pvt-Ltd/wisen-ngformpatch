# Field filtering

```typescript
import { trackForm } from 'wisen-ngformpatch';

trackForm(form, { exclude: ['/id', '/address/country', '/products/*/id'] });
trackForm(form, { include: ['/name', '/address'] });
```

- A path covers everything below it.
- `exclude` wins over `include`, whichever path is longer.
- With `include`, all other fields are excluded.
- Paths are the names in the form.

## What excluded means

An excluded field keeps its baseline value in the effective target. It never appears in a payload, in `changes()` or in the change count. It is not treated as removed.

Its value is still in `getBaseline()`, `getCurrent()` and `getTarget()`, because it is needed to compare arrays and to restore the form. Do not send these documents.

## When exclusion is impossible

Some updates would delete an excluded field on the server. They throw NFP017 instead:

- A group is removed or replaced by another type, and it contains an excluded field.
- An array is sent as a whole, and its saved items contain an excluded field. Use `jsonPatch()` with the `keyed` or `index` strategy: it changes only the other fields.
- An array with the `index` strategy changed its length, and excluded values no longer match their positions. Use `keyed`.

Removing a whole array item with `keyed` or `index` is allowed. That is what the user did.

## Fields that are never copied

```typescript
import { trackForm } from 'wisen-ngformpatch';

trackForm(form, { omitFromSnapshot: ['/password', '/avatar'] });
```

The value is not read into any snapshot. This suits passwords, and `File` objects that JSON cannot represent. Such a field cannot be sent, compared or restored. Array items cannot be omitted, only fields inside them.

The value is still in your Angular form. Filtering is not a security feature; see [security](security.md).
