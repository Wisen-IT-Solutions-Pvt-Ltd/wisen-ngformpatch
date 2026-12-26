# Safe submissions

## The problem

1. The saved age is 25. The user types 26 and saves.
2. While the request is running, the user types 27.
3. The server confirms 26.

`commit()` would now mark 27 as saved, although it was never sent. The change is lost.

## The solution

```typescript
const submission = tracker.prepare({ format: 'json-patch' });
if (submission.hasChanges) {
  http
    .patch(url, submission.payload, { headers: { 'Content-Type': submission.contentType } })
    .subscribe(() => {
      tracker.accept(submission);
      // The baseline is 26. The form shows 27, which is still unsaved.
    });
}
```

If the request fails, do nothing. The baseline did not change, and the next `prepare()` contains the changes again.

`prepare()` returns a frozen object with `id`, `format`, `contentType`, `payload`, `hasChanges` and `baselineRevision`. The `id` is unique within its tracker only. The library sends nothing itself.

## Rules of `accept()`

| Situation | Result |
|---|---|
| Accepted twice | NFP020 |
| The baseline changed after `prepare()` | NFP013 |
| Prepared by another tracker, or a copy of the object | NFP021 |
| The tracker was destroyed | NFP016 |

`canAccept(submission)` answers without throwing.

**One request at a time.** If two submissions overlap, only the first answer can be accepted; the second one is stale, even if the server applied both. Disable the button while saving, or use `exhaustMap` or `concatMap` and call `prepare()` inside it. After NFP013, load the resource and call `rebase()`.

**Destroyed components.** A tracker created in a component is destroyed with it. If the answer arrives later, `accept()` throws NFP016. Use `takeUntilDestroyed()`, or check `canAccept()`.

## Validation

```typescript
import { FormPatchValidationError } from 'wisen-ngformpatch';

try {
  tracker.prepare({ format: 'partial', requireValid: true });
} catch (error) {
  if (error instanceof FormPatchValidationError) console.log(error.status); // 'INVALID', 'PENDING' or 'DISABLED'
}
```

Validation is off by default. The library reads the status and never runs validators or marks controls as touched. `allowPending: true` accepts running async validators.

## ETag

Two people may edit the same resource. Let the server check the version:

```typescript
const submission = tracker.prepare({ format: 'merge-patch' });
http.patch(url, submission.payload, {
  headers: { 'Content-Type': submission.contentType, 'If-Match': etag },
});
```

See [customer-editor.ts](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/blob/main/examples/customer-editor.ts) for a complete component.
