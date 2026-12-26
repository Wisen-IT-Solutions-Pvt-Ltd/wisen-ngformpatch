# Contributing

Thank you for helping to improve wisen-ngformpatch.

## Setup

```bash
npm install
npm run playground          # demo app at http://localhost:4200
```

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Builds the library (Angular Package Format, partial compilation) into `dist/wisen-ngformpatch`. |
| `npm run test` | All tests (Vitest with jsdom; SSR and package tests run in Node). |
| `npm run test:coverage` | Tests with coverage thresholds. |
| `npm run test:integration` | Forms, baselines, submissions, signals, guard, examples and random forms. |
| `npm run test:conformance` | RFC 6902 and RFC 7396, checked with independent implementations and random documents. |
| `npm run test:security` | Prototype pollution, limits and privacy of messages. |
| `npm run test:ssr` | Server rendering and hydration. |
| `npm run test:compatibility` | Installs the packed library into clean Angular 20, 21 and 22 projects, runs the tests, type-checks and builds a consumer app. Writes `reports/compatibility.json`. Pass `-- 22` for one version. Run `npm run build && npm run pack` first after a change. |
| `npm run lint` / `npm run typecheck` | ESLint with type information, and `tsc`. |
| `npm run docs:check` | Type-checks the TypeScript examples of the documentation and checks links. |
| `npm run benchmark` | Speed and memory; needs a build. Writes `reports/benchmark.json`. Close other programs first. |
| `npm run size` | Added bundle size; needs a build. Writes `reports/size.json`. |
| `npm run playground` / `npm run playground:build` | Serves or builds the demo app. |
| `npm run pack:check` / `npm run pack` | Lists the package contents, or packs into `release/`. Neither publishes. |
| `npm run validate` | Type-check, lint, documentation, coverage, build, size and package check. |

## Guidelines

- Public Angular APIs only; `tests/compatibility/package.test.ts` checks this.
- A payload is correct or it is an error. Never generate one that silently loses a change.
- Compare values. Never use `dirty` or `touched` as evidence of a change.
- `core` must not import Angular or RxJS.
- Every error needs a stable code, a test and a message without form values.
- Changes to payload generation need a conformance or property test.
- Run `npm run size` before and after. Keep additions out of `core` if they need Angular.
- Update the README, `docs/` and `CHANGELOG.md` with behaviour changes.

## Releasing

1. Update the version in both `package.json` files and in `CHANGELOG.md`.
2. Run `npm run validate`, then `npm run pack` and `npm run test:compatibility`.
3. Start the **Release (manual)** workflow with `dry_run` first. It publishes only with `dry_run: false` and an approval of the `npm-release` environment.
