import { Component, computed, input, signal } from '@angular/core';
import type { FormPatchError, FormPatchTracker } from 'wisen-ngformpatch';

type Tab = 'partial' | 'json-patch' | 'merge-patch' | 'full' | 'baseline';
const TABS: { id: Tab; label: string }[] = [
  { id: 'partial', label: 'Partial JSON' },
  { id: 'json-patch', label: 'JSON Patch' },
  { id: 'merge-patch', label: 'Merge Patch' },
  { id: 'full', label: 'Current form' },
  { id: 'baseline', label: 'Baseline' },
];

/** Shows everything a tracker knows about its form. */
@Component({
  selector: 'pg-inspector',
  template: `
    <h3>Changes ({{ tracker().changeCountSignal() }})</h3>
    @if (tracker().errorSignal(); as error) {
      <p class="alert" role="alert">{{ error.message }}</p>
    }
    <ul class="paths">
      @for (change of tracker().changesSignal(); track $index) {
        <li class="{{ change.kind }}"><b>{{ change.kind }}</b> <code>{{ change.path || '(root)' }}</code></li>
      } @empty {
        <li class="muted">No differences from the baseline</li>
      }
    </ul>
    <div class="modes" role="tablist">
      @for (item of views(); track item.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === item.id" [class.on]="tab() === item.id" (click)="tab.set(item.id)">
          {{ item.label }} <small>{{ item.size }}</small>
        </button>
      }
    </div>
    <pre>{{ shown() }}</pre>
    <button type="button" (click)="copy()">{{ copied() ? 'Copied' : 'Copy' }}</button>
  `,
})
export class Inspector {
  readonly tracker = input.required<FormPatchTracker>();
  protected readonly tab = signal<Tab>('partial');
  protected readonly copied = signal(false);

  protected readonly views = computed(() => {
    const tracker = this.tracker();
    tracker.changesSignal(); // recompute with every change of the form
    const read: Record<Tab, () => unknown> = {
      partial: () => tracker.patch(),
      'json-patch': () => tracker.jsonPatch(),
      'merge-patch': () => tracker.mergePatch(),
      full: () => tracker.getCurrent() as unknown,
      baseline: () => tracker.getBaseline() as unknown,
    };
    return TABS.map((t) => {
      try {
        const value = read[t.id]();
        return { ...t, text: JSON.stringify(value, null, 2), size: `${new TextEncoder().encode(JSON.stringify(value)).length} B` };
      } catch (error) {
        return { ...t, text: (error as FormPatchError).message, size: (error as FormPatchError).code };
      }
    });
  });
  protected readonly shown = computed(() => this.views().find((v) => v.id === this.tab())!.text);

  protected copy(): void {
    void navigator.clipboard.writeText(this.shown()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    });
  }
}
