import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FormPatchValidationError, trackForm } from 'wisen-ngformpatch';

interface Customer {
  id: number;
  name: string;
  email: string;
  age: number;
  updatedAt: string;
}

@Component({
  selector: 'app-customer-editor',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()">
      <input formControlName="name" />
      <input formControlName="email" />
      <input type="number" formControlName="age" />
      <button [disabled]="!tracker.hasChangesSignal()">Save {{ tracker.changeCountSignal() }} changes</button>
      <button type="button" (click)="undo()">Undo</button>
    </form>
    <p>{{ message() }}</p>
  `,
})
export class CustomerEditor {
  private readonly http = inject(HttpClient);
  private etag = '';
  readonly message = signal('');

  readonly form = new FormGroup({
    id: new FormControl(0, { nonNullable: true }),
    name: new FormControl('', { nonNullable: true, validators: (c) => Validators.required(c) }),
    email: new FormControl('', { nonNullable: true }),
    age: new FormControl(0, { nonNullable: true }),
    updatedAt: new FormControl('', { nonNullable: true }),
  });

  readonly tracker = trackForm(this.form, {
    captureBaseline: 'manual', // there is nothing to compare with until load() has finished
    exclude: ['/id', '/updatedAt'],
  });

  load(id: number): void {
    this.http.get<Customer>(`/api/customers/${id}`, { observe: 'response' }).subscribe((response) => {
      this.etag = response.headers.get('ETag') ?? '';
      this.form.setValue(response.body!);
      this.tracker.commit();
    });
  }

  save(): void {
    let request;
    try {
      request = this.tracker.prepare({ format: 'json-patch', requireValid: true });
    } catch (error) {
      if (!(error instanceof FormPatchValidationError)) throw error;
      this.form.markAllAsTouched();
      this.message.set(error.status === 'PENDING' ? 'Still checking…' : 'Please correct the form');
      return;
    }
    if (!request.hasChanges) return;

    const submission = request;
    const headers = { 'Content-Type': submission.contentType, 'If-Match': this.etag };
    this.http.patch<Customer>(`/api/customers/${this.form.controls.id.value}`, submission.payload, { headers, observe: 'response' }).subscribe({
      next: (response) => {
        this.etag = response.headers.get('ETag') ?? '';
        // Edits made while the request was running stay unsaved.
        const { conflicts } = this.tracker.accept(submission, { serverValue: response.body, response: 'full', updateForm: true });
        this.message.set(conflicts.length ? `Please check: ${conflicts.map((c) => c.path).join(', ')}` : 'Saved');
      },
      error: () => this.message.set('Not saved'), // the baseline did not change, so save() can simply run again
    });
  }

  undo(): void {
    this.tracker.restoreValues({ markPristine: true });
  }
}
