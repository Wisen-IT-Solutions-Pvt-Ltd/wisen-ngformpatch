// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as root from 'wisen-ngformpatch';
import * as core from 'wisen-ngformpatch/core';
import * as router from 'wisen-ngformpatch/router';
import * as signals from 'wisen-ngformpatch/signals';

const lib = 'projects/wisen-ngformpatch';
const files = (readdirSync(lib, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => f.replace(/\\/g, '/'));
/** Code only: comments and message texts are not of interest here. */
const code = (file: string): string => readFileSync(join(lib, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const publicNames = (api: object): string[] => Object.keys(api).filter((k) => !k.startsWith('ɵ')).sort();

describe('package hygiene', () => {
  it('exports exactly the documented runtime API', () => {
    expect(publicNames(root)).toEqual(['FormPatchError', 'FormPatchValidationError', 'definePatchConfig', 'provideFormPatch', 'trackForm']);
    expect(publicNames(core)).toEqual(['FormPatchError', 'createJsonPatch', 'createMergePatch', 'createPartialPatch', 'diffValues']);
    expect(publicNames(router)).toEqual(['createUnsavedChangesGuard', 'warnBeforeUnload']);
    expect(publicNames(signals)).toEqual(['trackSignalForm']);
    expect(root.FormPatchError).toBe(core.FormPatchError);
  });

  it('has no runtime dependency except tslib', () => {
    const pkg = JSON.parse(readFileSync(`${lib}/package.json`, 'utf8')) as { dependencies: object; peerDependencies: object; sideEffects: boolean };
    expect(Object.keys(pkg.dependencies)).toEqual(['tslib']);
    expect(Object.keys(pkg.peerDependencies)).toEqual(['@angular/core', '@angular/forms', '@angular/router', 'rxjs']);
    expect(pkg.sideEffects).toBe(false);
  });

  it('core imports nothing from outside; the router is needed for types only', () => {
    for (const file of files) {
      const imports = [...code(file).matchAll(/^(import|export)\b[^;]*? from '([^']+)'/gm)].map((m) => m[2]!);
      const allowed = file.startsWith('core/') ? /^\.\.?\// : /^(\.\.?\/|@angular\/(core|forms|router)$|rxjs$|wisen-ngformpatch(\/core)?$)/;
      for (const from of imports) expect([file, from]).toEqual([file, expect.stringMatching(allowed)]);
      for (const m of code(file).matchAll(/^import (type )?[^;]*? from '@angular\/router'/gm)) expect(m[1]).toBe('type ');
    }
  });

  it.each(files)('%s: public Angular APIs only; no timers, storage, network, console or eval', (file) => {
    const text = code(file);
    for (const m of text.matchAll(/^import ([^;]*?) from '@angular\/[^']+'/gm)) expect(m[1]).not.toContain('ɵ');
    expect(text).not.toMatch(/\._(?:events|onCollectionChange|parent|pendingDirty|updateValue)\b|ngDevMode|\bSIGNAL\b/);
    expect(text).not.toMatch(/\bset(Interval|Timeout)\(|requestAnimationFrame|queueMicrotask/);
    expect(text).not.toMatch(/\bwindow\.|\bdocument\.|localStorage|sessionStorage|indexedDB|\bconsole\./);
    expect(text).not.toMatch(/\bfetch\(|XMLHttpRequest|HttpClient|sendBeacon|WebSocket|\beval\(|new Function|JSON\.parse/);
    expect(text).not.toMatch(/prototype\.\w+\s*=[^=]/);
  });
});
