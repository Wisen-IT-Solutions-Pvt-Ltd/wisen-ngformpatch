# JSON Merge Patch (RFC 7396)

```typescript
form.patchValue({ age: 26 });
tracker.mergePatch(); // { age: 26 }
```

Content type: `application/merge-patch+json`. Arrays are replaced as a whole.

## Null means delete

In a merge patch, a `null` member removes the property. A removed control therefore gives `{ "nickname": null }`. The other side of this: the format **cannot store** `null`.

```typescript
form.controls.middleName.setValue(null);
tracker.mergePatch(); // throws NFP007: the server would delete middleName instead
tracker.jsonPatch();  // [{ op: 'replace', path: '/middleName', value: null }]
```

The library never deletes silently and never switches the format for you. If your backend treats a missing property and `null` as the same thing, use [partial JSON](partial-json.md), which sends `null` as a value.

This applies to `null` in objects at any level, also in new ones. Inside arrays `null` is an ordinary value.

An unchanged form gives `{}`. If the root is not an object, you get the value itself, because `{}` would replace an array with an object.

## Verification

The examples of the RFC and thousands of random document pairs are applied with two independent implementations. Pairs that need a stored `null` must fail, and no others.
