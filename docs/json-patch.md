# JSON Patch (RFC 6902)

```typescript
form.patchValue({ age: 26, address: { city: 'Bangalore' } });
tracker.jsonPatch();
// [
//   { op: 'replace', path: '/age', value: 26 },
//   { op: 'replace', path: '/address/city', value: 'Bangalore' },
// ]
```

Content type: `application/json-patch+json`. The operations are applied in order; do not sort or filter them.

- `add`, `remove` and `replace` are generated for all differences, `move` only for [keyed arrays](form-array.md#keyed), and `test` only on request. `copy` is never generated.
- The same input always gives the same operations. Within an object, removals come first.
- Array items are removed from the end, so that positions stay valid.
- The patch is correct, not guaranteed to be the shortest possible. For small forms it can be larger than the whole document.

Correctness is checked with random documents: applying the patch with `fast-json-patch`, an independent implementation, must give the intended document.

## Refuse a patch on outdated data

`testPaths` adds `test` operations with the baseline values. The server must reject the whole patch when one fails:

```typescript
const submission = tracker.prepare({ format: 'json-patch', testPaths: ['/updatedAt'] });
// [{ op: 'test', path: '/updatedAt', value: '…' }, …]
```

An ETag with `If-Match` does the same for the whole resource; see [safe submissions](safe-submissions.md#etag).

## Which format?

| | Partial JSON | Merge Patch | JSON Patch |
|---|---|---|---|
| Standard | no | RFC 7396 | RFC 6902 |
| Set a property to `null` | yes | **no** | yes |
| Remove a property | no | yes, with `null` | yes |
| Change one array item | no, whole array | no, whole array | yes |
| Order of array items | whole array | whole array | `move` |
| Needs server support | some merging | yes | yes |

Not every backend supports every format. An unsupported one is usually answered with 415.
