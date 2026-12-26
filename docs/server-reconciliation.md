# Server reconciliation

Servers change what they receive: they trim names, round prices, create ids and update timestamps. Pass the answer to `accept()` and say what it is:

```typescript
const submission = tracker.prepare({ format: 'partial' });
http.patch(url, submission.payload).subscribe((response) => {
  const result = tracker.accept(submission, { serverValue: response, response: 'full', updateForm: true });
  if (result.conflicts.length) console.log(result.conflicts.map((c) => c.path));
});
```

| `response` | Meaning |
|---|---|
| `'full'` | The complete resource. A field that is missing no longer exists |
| `'partial'` | Only some fields. The others are as submitted. Objects are merged, arrays replaced |

There is no default, because a wrong guess would look like deleted fields.

## What happens

The new baseline is the server's version. Then each value the server changed is compared with the form:

| The form shows | Result |
|---|---|
| the submitted value | listed in `serverChanges`; with `updateForm: true` it is written to the control and listed in `updated` |
| the server's value | nothing to do |
| something else: the user edited it meanwhile | listed in `conflicts`; the form is never overwritten |

A conflict has `path`, `submitted`, `server` and `current`. The user's value stays an unsaved change, so the next save sends it. To take the server's value instead:

```typescript
tracker.restoreValues({ paths: ['/age'] });
```

## Limits

- Arrays are compared as a whole. If the user edited one row and the server another, the array is a conflict.
- `updateForm` changes an array only when its length matches. For new rows pass `factories`, as in [restore](baseline-management.md#restore).
- Without `updateForm`, a value the server changed shows up as a difference, because the form still has the old one.
- There is no automatic merging of conflicts.

To replace the baseline without a submission, use `rebase(value)`.
