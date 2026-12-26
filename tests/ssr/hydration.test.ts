import { type ApplicationRef } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { App, appConfig } from './app';

describe('hydration', () => {
  it('reuses the server DOM, without mismatches, and stays reactive', async () => {
    // In the workspace the package is an alias for the source; elsewhere it is installed.
    const source = existsSync('node_modules/wisen-ngformpatch') ? [] : ['--source'];
    const html = execFileSync(process.execPath, ['tests/ssr/render.mjs', ...source], { encoding: 'utf8' });
    expect(html).toContain('ngh=');
    document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>|<\/html>[\s\S]*$/g, '');
    const p = document.querySelector('p')!;
    const input = document.querySelector('input')!;
    const errors = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];

    const app: ApplicationRef = await bootstrapApplication(App, appConfig({ name: 'erin', delay: 0 }));
    await app.whenStable();
    expect(document.querySelector('p')).toBe(p);
    expect(document.querySelector('input')).toBe(input);
    expect([p.textContent, input.value]).toEqual(['saved', 'erin']);

    document.querySelector('button')!.click();
    await app.whenStable();
    expect([p.textContent, input.value]).toEqual(['/name', 'renamed']);
    for (const e of errors) expect(e).not.toHaveBeenCalled();
    app.destroy();
  }, 30_000);
});
