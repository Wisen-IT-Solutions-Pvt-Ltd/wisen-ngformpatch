# Architecture

```text
wisen-ngformpatch/core     pure functions, no Angular
        ▲
wisen-ngformpatch          tracker, Reactive Forms, providers
        ▲
wisen-ngformpatch/signals  model signals

wisen-ngformpatch/router   guard and beforeunload (router types only)
```

## From form to payload

1. **Read** (`snapshot.ts`, `form-source.ts`). The form is copied into a frozen JSON document. Normalization, safety checks and limits happen here. Disabled controls are remembered next to the document, not removed from it.
2. **Target** (`target.ts`). Baseline and current document are combined into the *effective target*: the baseline plus every change that may be sent. Excluded and disabled fields and accepted differences keep their baseline value. Unchanged parts are returned by identity, so `target === baseline` means "no changes", and later steps skip them.
3. **Generate** (`patch.ts`). Payloads and change records are differences between two plain documents, baseline and target. Policies no longer matter, except for one check: no payload may contain or delete an excluded field.

This split is why disabled controls never look like deletions, and why `accept()` is safe: a submission keeps its target, and accepting it makes this target the baseline.

## Paths

All configured paths are compiled into one trie. While a document is read, a cursor moves through it. Where nothing is configured, a shared empty cursor makes this free.

## Keyed arrays

Items are matched with a Map. Items that keep their relative order (a longest increasing subsequence) stay; the others are moved. The operations are simulated on a list of positions, so that every index is right at the moment it is applied.

## Reactivity

The first use of a signal or observable creates one subscription to `form.events` of the root. An event only increases a version signal. The comparison runs when somebody reads the state.

## Shared internals

Names with `ɵ` connect the entry points of this package. They are not public and may change in any release.
