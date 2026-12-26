# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-26

First release. *Send only what changed.*

### Added

- `trackForm()`: compares a Reactive Form with an independent baseline, by value.
- Partial JSON, JSON Patch (RFC 6902) and JSON Merge Patch (RFC 7396). Changes that a format cannot express are errors.
- `FormArray` strategies `replace`, `index` and `keyed`, with `move` operations, and `arrayChanges()`.
- `include`, `exclude`, `omitFromSnapshot`, disabled-control policies, normalization and custom equality.
- `prepare()` and `accept()`: only what was sent becomes the baseline. Server answers can be reconciled, with conflicts reported.
- `commit()`, `rebase()` and `restoreValues()`.
- `alwaysInclude`, `atomic`, `testPaths` and `allowNewWithoutKey` for common API requirements.
- Signals and observables for the reactive state.
- `wisen-ngformpatch/router`: `createUnsavedChangesGuard()` and `warnBeforeUnload()`.
- `wisen-ngformpatch/signals`: `trackSignalForm()` for Signal Forms models.
- `wisen-ngformpatch/core`: pure functions without Angular.
- `provideFormPatch()` and `definePatchConfig()` for shared configuration.
- Error codes NFP001 to NFP021.

### Verified

- The packed package on Angular 20, 21 and 22: tests, type-check and production build.
- Zoneless change detection, concurrent server rendering and hydration.

### Known limitations

- Overlapping submissions are refused, not merged.
- `trackSignalForm()` knows the model, not the field state.
- All four `core` functions together are slightly above the 5 KB gzip design target; see [docs/performance.md](docs/performance.md).

See [docs/limitations.md](docs/limitations.md).

[0.1.0]: https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/releases/tag/v0.1.0
