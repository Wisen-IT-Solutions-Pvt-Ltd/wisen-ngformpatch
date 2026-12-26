# Configuration

All options are optional. Unknown names, wrong values and invalid paths throw (NFP004, NFP011, NFP015) when the tracker is created.

| Option | Default | Meaning |
|---|---|---|
| `baseline` | the current form value | The saved value to compare with |
| `captureBaseline` | `'immediate'` | `'manual'`: no baseline until `commit()` or `rebase()` |
| `unknownBaselineFields` | `'ignore'` | Properties of a baseline or server value without a control. `'track'` treats them as removed by the form |
| `disabledControls` | `'exclude'` | [Disabled controls](disabled-controls.md) keep their baseline value; `'include'` compares them |
| `include`, `exclude` | everything | [Field filters](field-filtering.md) |
| `omitFromSnapshot` | none | Fields that are never copied |
| `fields` | none | `normalize`, `equal`, `restore`, `atomic` by path; see [normalization](normalization.md) and [custom equality](custom-equality.md) |
| `arrays` | none | [Array strategies](form-array.md) by path |
| `arrayStrategy` | `'replace'` | Strategy of arrays not listed in `arrays`: `'replace'` or `'index'` |
| `partialDeletion` | `'error'` | `'null'` sends `null` for a removed property in [partial JSON](partial-json.md#removed-properties) |
| `undefinedPolicy` | `'reject'` | `'omit'` leaves undefined properties out |
| `requireValid`, `allowPending` | `false` | Defaults for [`prepare()`](safe-submissions.md#validation) |
| `maxDepth` | 32 | Levels of nesting |
| `maxNodes` | 100 000 | Values per document |
| `maxOperations` | 10 000 | Operations per JSON Patch |
| `injector` | the current one | Where to find defaults and the `DestroyRef` outside an injection context |

A limit that is exceeded throws. You never get part of a patch.

## Paths

Paths are JSON Pointers (RFC 6901): `/address/city`, `/products/0/quantity`, and the empty string for the whole form. In a name, write `~` as `~0` and `/` as `~1`.

In the configuration, `*` stands for any one segment: `/products/*/internalId`. This is an extension; JSON Pointer has no wildcards. Results such as `changedPaths()` never contain it. An exact path is preferred to a wildcard for `fields` and `arrays`.

## One configuration for several forms

```typescript
import { definePatchConfig, trackForm } from 'wisen-ngformpatch';

const customerPatchConfig = definePatchConfig({
  exclude: ['/id', '/createdAt', '/updatedAt'],
  arrays: { '/products': { strategy: 'keyed', key: 'id' } },
  fields: { '/email': { normalize: (value: string) => value.trim().toLowerCase() } },
});

const tracker = trackForm(form, customerPatchConfig);
```

`definePatchConfig()` checks the configuration where it is written and freezes it. Each tracker makes its own copy.

## Application-wide defaults

```typescript
import type { ApplicationConfig } from '@angular/core';
import { provideFormPatch } from 'wisen-ngformpatch';

export const appConfig: ApplicationConfig = {
  providers: [provideFormPatch({ disabledControls: 'include', maxDepth: 20 })],
};
```

Options that depend on one form (`exclude`, `fields`, `arrays` and similar) are not available here. The order is: tracker, route providers, application providers, library defaults. A tracker created outside an injection context needs `injector` to see the provided defaults. There is no global state, so several applications on one page do not affect each other.
