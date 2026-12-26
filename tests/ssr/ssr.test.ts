// @vitest-environment node
import { ApplicationRef, PendingTasks, inject, provideEnvironmentInitializer } from '@angular/core';
import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { describe, expect, it } from 'vitest';
import { App, USER, appConfig } from './app';

function render(name: string, delay: number, trackers: App['tracker'][]) {
  const wait = provideEnvironmentInitializer(() => {
    // Keeps the render open, so that two renders overlap.
    const app = inject(ApplicationRef);
    const done = inject(PendingTasks).add();
    setTimeout(() => {
      trackers.push((app.components[0]!.instance as App).tracker);
      done();
    }, inject(USER).delay);
  });
  return renderApplication((context: BootstrapContext) => bootstrapApplication(App, { providers: [...appConfig({ name, delay }).providers, provideServerRendering(), wait] }, context), {
    document: '<html><head></head><body><app-root></app-root></body></html>',
    url: '/',
  });
}

describe('server-side rendering', () => {
  it('renders, isolates concurrent requests, serializes nothing and cleans up', async () => {
    const trackers: App['tracker'][] = [];
    const [a, b] = await Promise.all([render('alice', 60, trackers), render('bob', 10, trackers)]);
    expect(a).toContain('<p>saved</p>');
    expect(b).toContain('<p>/pin</p>');
    for (const html of [a, b]) expect(html).not.toMatch(/SSR-SECRET|baseline|NFP0/);
    expect(a).not.toContain('bob');
    expect(trackers).toHaveLength(2);
    expect(trackers.every((t) => t.destroyed)).toBe(true);
    expect(Object.keys(globalThis).filter((k) => /wisen|nfp|patch/i.test(k))).toEqual([]);
    expect(typeof window).toBe('undefined');
  });
});
