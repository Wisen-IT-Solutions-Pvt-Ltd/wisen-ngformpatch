# Custom equality

`equal` decides whether a difference counts:

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, {
  fields: {
    '/age': { equal: (previous: number, current: number) => Math.abs(previous - current) < 1 },
  },
});
```

- It receives normalized values. `previous` is the baseline.
- It is called only when both sides have a value and they differ.
- It may be set on a group or array, too. Return true to ignore all differences inside.
- If it returns true, the payload keeps the baseline value. A patch therefore produces the *effective target* (`getTarget()`), not every raw form value.
- After `commit()` the old baseline value stays. Small steps add up and are noticed once they exceed the tolerance.
- If it throws, you get NFP010.

Prefer `normalize` when there is one correct form, such as lower-case emails. Use `equal` for tolerances.
