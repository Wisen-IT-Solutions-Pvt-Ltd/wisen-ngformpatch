# Performance

Measured with `npm run benchmark` and `npm run size` on the built package, with real Angular forms. Node 24.18.0, Angular 20.3.36, Intel(R) Core(TM) i7-10870H CPU @ 2.20GHz, 2026-12-26. Times are medians in milliseconds for one call. Your numbers will differ.

## Forms

One field was changed for the payload columns.

| Form | `trackForm()` | `hasChanges()`, unchanged | `patch()` | `jsonPatch()` | `mergePatch()` |
|---|---|---|---|---|---|
| 10 fields | 0.0252 | 0.00592 | 0.00673 | 0.00885 | 0.00668 |
| 100 fields | 0.0579 | 0.0897 | 0.107 | 0.126 | 0.114 |
| 1,000 fields | 0.623 | 1.59 | 1.89 | 1.95 | 1.96 |
| 5,000 fields | 4.35 | 8.38 | 8.67 | 9.47 | 8.09 |
| 20 nested groups | 0.0426 | 0.0391 | 0.0412 | 0.0398 | 0.0435 |
| array, 100 rows, keyed | 0.197 | 0.308 | 0.396 | 0.326 | 0.377 |
| array, 1,000 rows, keyed | 1.79 | 3.87 | 5.02 | 4.46 | 5.05 |

Every call reads the whole form. That is what makes silent changes visible, and for ordinary forms it takes a fraction of a millisecond.

## Other operations

| Operation | ms |
|---|---|
| patch(), 500 of 1,000 fields changed | 2.03 |
| jsonPatch(), 1,000 rows: 50 removed, 50 added, 20 moved | 5.04 |
| jsonPatch(), 1,000 rows reversed | 5.26 |
| commit(), 1,000 fields | 2.36 |
| setValue(), 100 fields, no tracker | 0.0364 |
| setValue(), 100 fields, tracker subscribed | 0.0318 |
| setValue(), 100 fields, changesSignal read each time | 0.198 |
| pure createPartialPatch(), 1,000 objects | 4.13 |
| pure createJsonPatch() by index, 1,000 objects | 3.4 |
| pure createMergePatch(), 1,000 objects | 4.05 |

An event of the form does no comparison. It is made when a signal is read, once for all signals. Trackers whose signals and observables are not used do not subscribe.

## Payload size

Bytes of JSON for the forms above, with one changed field:

| Form | Whole form | Partial JSON | JSON Patch |
|---|---|---|---|
| 10 fields | 187 | 16 | 49 |
| 100 fields | 2,077 | 16 | 49 |
| 1,000 fields | 22,777 | 16 | 49 |
| 5,000 fields | 122,777 | 16 | 49 |
| 20 nested groups | 452 | 7 | 40 |
| array, 100 rows, keyed | 5,516 | 5,516 | 55 |
| array, 1,000 rows, keyed | 58,049 | 58,049 | 56 |

Partial JSON always sends whole arrays, so it saves nothing when the form is one large array. JSON Patch has a fixed cost for each operation. For a form with a few short fields, or when most fields changed, it can be larger than the whole document.

## Memory

| | KB |
|---|---|
| Per tracker of 1,000 fields | 11.9 |
| Growth after 2,000 prepare/accept cycles | 105 |

A tracker keeps one baseline and no history. Strings are shared with the form.

## Bundle size

Added to a production build that already uses Reactive Forms, gzip:

| Use | Bytes | Design target |
|---|---|---|
| core: all four pure functions | 5,201 | 5,120: missed |
| core: createPartialPatch only | 4,144 |  |
| trackForm() | 10,355 |  |
| full public API, all entry points | 11,221 | 12,288: met |

The target for "core: all four pure functions" is missed by 81 bytes.
