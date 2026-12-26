// Incremental bundle size, measured the way a consumer sees it: a minimal
// standalone Angular app is built with the Angular CLI (AOT, production
// optimization) with and without the library, and the gzipped JavaScript is
// compared. The built package (dist/) is linked in under its real name.
//
// `target` is the design goal from the specification; `budget` is the enforced
// regression limit, set from the measured size. Both are gzip bytes.
import { exec } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';

const run = promisify(exec);
const PARALLEL = 2;
const dist = resolve('dist/wisen-ngformpatch');
if (!existsSync(join(dist, 'package.json'))) {
  console.error('Run `npm run build` first.');
  process.exit(1);
}

// Inside the workspace, so @angular/* resolve from the workspace node_modules.
const app = resolve('.size-consumer');
rmSync(app, { recursive: true, force: true });
mkdirSync(join(app, 'node_modules'), { recursive: true });
symlinkSync(dist, join(app, 'node_modules', 'wisen-ngformpatch'), 'junction');

const lib = 'wisen-ngformpatch';
const all = `t.patch(); t.jsonPatch(); t.mergePatch(); t.restoreValues(); t.commit(); t.accept(t.prepare({ format: 'partial' })); t.changes$.subscribe(console.log); console.log(t.arrayChanges('/a'), t.errorSignal());`;
const variants = {
  // The baseline already uses Reactive Forms and the RxJS operators every Angular app contains.
  baseline: { imports: '', body: '' },
  core: { imports: `import { createJsonPatch, createMergePatch, createPartialPatch, diffValues } from '${lib}/core';`, body: `console.log(createJsonPatch({}, this.form.value), createMergePatch({}, this.form.value), createPartialPatch({}, this.form.value), diffValues({}, this.form.value));` },
  partial: { imports: `import { createPartialPatch } from '${lib}/core';`, body: `console.log(createPartialPatch({}, this.form.value));` },
  tracker: { imports: `import { trackForm } from '${lib}';`, body: `const t = trackForm(this.form); console.log(t.patch());` },
  full: {
    imports: `import { trackForm, provideFormPatch, definePatchConfig, FormPatchValidationError } from '${lib}';\nimport { trackSignalForm } from '${lib}/signals';\nimport { createUnsavedChangesGuard, warnBeforeUnload } from '${lib}/router';\nimport { createJsonPatch, createMergePatch, createPartialPatch, diffValues } from '${lib}/core';`,
    body: `const t = trackForm(this.form, definePatchConfig({})); ${all}
    console.log(trackSignalForm(signal({ a: 1 })).patch(), createUnsavedChangesGuard(() => t, () => true), warnBeforeUnload(t), FormPatchValidationError, createJsonPatch({}, {}), createMergePatch({}, {}), createPartialPatch({}, {}), diffValues({}, {}));`,
    providers: `provideFormPatch({}),`,
  },
};

const projects = {};
for (const [name, v] of Object.entries(variants)) {
  mkdirSync(join(app, name), { recursive: true });
  writeFileSync(
    join(app, name, 'main.ts'),
    `import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { bootstrapApplication } from '@angular/platform-browser';
${v.imports}

@Component({ selector: 'app-root', imports: [ReactiveFormsModule], template: '<form [formGroup]="form"><input formControlName="a"></form>{{ other() }}' })
class App {
  readonly other = signal(1);
  readonly form = new FormGroup({ a: new FormControl('x') });
  constructor() {
    ${v.body}
  }
}

bootstrapApplication(App, { providers: [provideZonelessChangeDetection(), ${v.providers ?? ''}] }).catch((e) => console.error(e));
`,
  );
  writeFileSync(join(app, name, 'index.html'), '<!doctype html><html><head><title>c</title></head><body><app-root></app-root></body></html>');
  writeFileSync(
    join(app, `tsconfig.${name}.json`),
    JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ES2022', moduleResolution: 'bundler', strict: true, lib: ['ES2022', 'DOM'], skipLibCheck: true }, files: [`${name}/main.ts`] }),
  );
  projects[name] = {
    projectType: 'application',
    root: '',
    sourceRoot: name,
    architect: {
      build: {
        builder: '@angular/build:application',
        options: { outputPath: `dist/${name}`, index: `${name}/index.html`, browser: `${name}/main.ts`, tsConfig: `tsconfig.${name}.json`, optimization: true, outputHashing: 'none', extractLicenses: false, sourceMap: false },
      },
    },
  };
}
writeFileSync(join(app, 'angular.json'), JSON.stringify({ version: 1, cli: { analytics: false, cache: { enabled: false } }, projects }));
writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'size-consumer', private: true }));

const ng = resolve('node_modules/@angular/cli/bin/ng.js');
const gzip = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.js') && statSync(join(dir, f)).isFile())
    .reduce((n, f) => n + gzipSync(readFileSync(join(dir, f)), { level: 9 }).byteLength, 0);
const sizes = {};
const todo = Object.keys(variants);
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let name = todo.shift(); name; name = todo.shift()) {
      await run(`node "${ng}" build ${name}`, { cwd: app, maxBuffer: 1 << 26 });
      sizes[name] = gzip(join(app, 'dist', name, 'browser'));
    }
  }),
);

const scenarios = [
  { scenario: 'core: all four pure functions', variant: 'core', target: 5 * 1024, budget: 6 * 1024 },
  { scenario: 'core: createPartialPatch only', variant: 'partial', budget: 5 * 1024 },
  { scenario: 'trackForm()', variant: 'tracker', budget: 12 * 1024 },
  { scenario: 'full public API, all entry points', variant: 'full', target: 12 * 1024, budget: 12 * 1024 },
];
const results = scenarios.map((s) => {
  const gz = sizes[s.variant] - sizes.baseline;
  return { scenario: s.scenario, incrementalGzip: gz, target: s.target ?? null, targetMet: s.target ? gz <= s.target : null, budget: s.budget, withinBudget: gz <= s.budget };
});
console.table(results);
mkdirSync('reports', { recursive: true });
writeFileSync(
  'reports/size.json',
  JSON.stringify({ measuredAt: new Date().toISOString(), method: 'Angular CLI production build of a minimal zoneless app, gzip -9 of all JS, minus the same app without the library', angular: JSON.parse(readFileSync('node_modules/@angular/core/package.json', 'utf8')).version, baselineGzip: sizes.baseline, results }, null, 2) + '\n',
);
rmSync(app, { recursive: true, force: true });
for (const r of results.filter((x) => x.targetMet === false)) console.warn(`Design target not met: ${r.scenario} is ${r.incrementalGzip} B gzip (target ${r.target} B).`);
const failed = results.filter((r) => !r.withinBudget);
if (failed.length) {
  console.error(`Size budget exceeded: ${failed.map((r) => r.scenario).join(', ')}`);
  process.exitCode = 1;
}
