# FormArray

How an array is compared is your decision, because only you know what identifies an item.

| Strategy | Compares | JSON Patch | Use it for |
|---|---|---|---|
| `replace` (default) | the whole array | one `replace` | short lists |
| `index` | item 0 with item 0, … | changes, additions and removals at the end | lists where the position is the identity |
| `keyed` | items with the same key | `remove`, `move`, `add` and nested changes | rows with an id |

Partial JSON and Merge Patch always send the whole array. The strategy still matters for them when items contain [disabled fields](disabled-controls.md#inside-arrays).

```typescript
import { trackForm } from 'wisen-ngformpatch';

const tracker = trackForm(form, {
  arrays: {
    '/products': { strategy: 'keyed', key: 'id' },
    '/products/*/tags': { strategy: 'index' },
  },
});
```

## Keyed

Keys are used to match items. The generated paths contain positions, as JSON Patch requires:

```typescript
form.controls.products.removeAt(1);
form.controls.products.at(0).controls.quantity.setValue(3);
form.controls.products.push(createRow({ id: 103, name: 'New', quantity: 1 }));
tracker.jsonPatch();
// [
//   { op: 'remove', path: '/products/1' },
//   { op: 'add', path: '/products/1', value: { id: 103, name: 'New', quantity: 1 } },
//   { op: 'replace', path: '/products/0/quantity', value: 3 },
// ]
```

- Reordering gives `move` operations, only for the items that really have to move.
- A key is a number or a non-empty string. `1` and `'1'` are different.
- An item whose key changed is a removed and an added item.
- Duplicate keys throw NFP005 and missing keys NFP006. With `onKeyConflict: 'replace'` the whole array is sent instead.
- Matching takes linear time; finding the moves takes n log n.

## New rows without an id

Often the server creates the id. Allow that explicitly:

```typescript
import { trackForm } from 'wisen-ngformpatch';

trackForm(form, {
  arrays: { '/products': { strategy: 'keyed', key: 'id', allowNewWithoutKey: true } },
});
```

After saving, the baseline needs the new ids. Pass the server's answer to `accept()`, or call `rebase()`. Otherwise the next comparison reports NFP006.

## A summary for custom APIs

```typescript
tracker.arrayChanges('/products');
// {
//   added: [{ id: 103, … }],
//   removed: [{ id: 102, … }],
//   updated: [{ key: 101, changes: { quantity: 3 } }],
//   reordered: false,
// }
```

This needs the `keyed` strategy. It is **not** a JSON Patch or a merge patch, only a description you can turn into your own commands.
