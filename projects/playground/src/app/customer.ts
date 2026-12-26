import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { type FormPatchError, trackForm, type FormPatchFormat, type PreparedFormPatch } from 'wisen-ngformpatch';
import { warnBeforeUnload } from 'wisen-ngformpatch/router';
import { Inspector } from './inspector';

@Component({
  selector: 'pg-customer',
  imports: [ReactiveFormsModule, Inspector],
  template: `
    <h2>Customer profile <small>nested groups, normalization, safe saving</small></h2>
    <form [formGroup]="form" class="fields">
      <label>Name <input formControlName="name" /></label>
      <label>Email <small>trimmed, lower case</small> <input formControlName="email" /></label>
      <label>Phone <small>empty becomes null</small> <input formControlName="phone" /></label>
      <label>Age <input type="number" formControlName="age" /></label>
      <label>Date of birth <input type="date" formControlName="dateOfBirth" /></label>
      <label>Role <select formControlName="role"><option>viewer</option><option>editor</option><option>admin</option></select></label>
      <fieldset formGroupName="address"><legend>Address</legend>
        <label>Street <input formControlName="street" /></label>
        <label>City <input formControlName="city" /></label>
        <label>Country <input formControlName="country" /></label>
      </fieldset>
      <fieldset formGroupName="preferences"><legend>Preferences</legend>
        <label class="check"><input type="checkbox" formControlName="newsletter" /> Newsletter</label>
        <label class="check"><input type="checkbox" formControlName="sms" /> SMS</label>
      </fieldset>
    </form>
    <div class="actions">
      <label>Format <select [value]="format()" (change)="format.set($any($event.target).value)">
        <option value="partial">partial</option><option value="json-patch">json-patch</option><option value="merge-patch">merge-patch</option>
      </select></label>
      <button type="button" class="on" [disabled]="!tracker.hasChangesSignal()" (click)="send()">Save</button>
      <button type="button" (click)="tracker.restoreValues({ markPristine: true })">Restore</button>
      <button type="button" (click)="tracker.commit()">Commit</button>
    </div>
    @if (pending().length) {
      <p class="muted">Edit the form now: what you change stays unsaved. Accept two requests to see a stale one refused.</p>
    }
    @for (request of pending(); track request.id) {
      <div class="request">
        <code>PATCH {{ request.id }} · {{ request.contentType }}</code>
        <button type="button" (click)="answer(request, true)">Server: 200</button>
        <button type="button" (click)="answer(request, true, true)">Server: 200, name in capitals</button>
        <button type="button" (click)="answer(request, false)">Server: 500</button>
      </div>
    }
    <output>{{ message() }}</output>
    <p>Unsaved changes: <b>{{ tracker.hasChangesSignal() ? 'yes' : 'no' }}</b> · Angular dirty: <b>{{ dirty() ? 'yes' : 'no' }}</b></p>
    <pg-inspector [tracker]="tracker" />
  `,
})
export class CustomerDemo {
  private readonly fb = inject(NonNullableFormBuilder);
  readonly form = this.fb.group({
    id: 101,
    name: ['John', Validators.required],
    email: 'john@example.com',
    phone: new FormControl<string | null>(null),
    age: 25,
    dateOfBirth: '2000-01-31',
    role: 'viewer',
    address: this.fb.group({ street: 'Main Road', city: 'Chennai', country: 'India' }),
    preferences: this.fb.group({ newsletter: true, sms: false }),
  });
  readonly tracker = trackForm(this.form, {
    exclude: ['/id'],
    fields: {
      '/email': { normalize: (v: string) => v.trim().toLowerCase() },
      '/phone': { normalize: (v: string | null) => v?.trim() || null },
    },
  });
  protected readonly format = signal<FormPatchFormat>('partial');
  protected readonly pending = signal<readonly PreparedFormPatch[]>([]);
  protected readonly message = signal('');
  protected readonly dirty = computed(() => {
    this.tracker.changesSignal();
    return this.form.dirty;
  });

  constructor() {
    warnBeforeUnload(this.tracker);
  }

  protected send(): void {
    try {
      const request = this.tracker.prepare({ format: this.format(), requireValid: true });
      if (request.hasChanges) this.pending.update((p) => [...p, request]);
      this.message.set('');
    } catch (error) {
      this.message.set((error as FormPatchError).message);
    }
  }

  protected answer(request: PreparedFormPatch, ok: boolean, capitals = false): void {
    this.pending.update((p) => p.filter((r) => r !== request));
    if (!ok) return this.message.set('The request failed. The baseline did not change, so nothing is lost.');
    try {
      const { conflicts, updated } = this.tracker.accept(
        request,
        capitals ? { response: 'partial', serverValue: { name: this.tracker.getTarget().name.toUpperCase() }, updateForm: true } : {},
      );
      this.message.set(`Accepted. Conflicts: ${conflicts.map((c) => c.path).join(', ') || 'none'}. Updated by the server: ${updated.join(', ') || 'none'}.`);
    } catch (error) {
      this.message.set((error as FormPatchError).message);
    }
  }
}

