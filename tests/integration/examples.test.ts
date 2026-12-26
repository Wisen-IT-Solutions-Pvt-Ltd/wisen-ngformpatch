import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { trackForm } from 'wisen-ngformpatch';
import { routes } from '../../examples/app.routes';
import { createPersonEditor } from '../../examples/custom-format';
import { CustomerEditor } from '../../examples/customer-editor';
import { OrderEditor } from '../../examples/order-editor';
import { customerPatchConfig } from '../../examples/shared-config';
import { createProfileEditor } from '../../examples/signal-form';
import { applyJson } from '../helpers';

describe('examples', () => {
  it('customer editor: load, save, edit during the request, conflict, retry and undo', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const { componentInstance: editor } = TestBed.createComponent(CustomerEditor);
    const http = TestBed.inject(HttpTestingController);
    const saved = { id: 7, name: 'John', email: 'j@x.com', age: 25, updatedAt: 't0' };
    editor.load(7);
    http.expectOne('/api/customers/7').flush(saved, { headers: { ETag: '"1"' } });
    editor.save();
    http.expectNone('/api/customers/7'); // nothing to send

    editor.form.controls.age.setValue(26);
    editor.save();
    editor.form.controls.age.setValue(27);
    const request = http.expectOne('/api/customers/7');
    expect([request.request.method, request.request.headers.get('Content-Type'), request.request.headers.get('If-Match')]).toEqual(['PATCH', 'application/json-patch+json', '"1"']);
    expect(request.request.body).toEqual([{ op: 'replace', path: '/age', value: 26 }]);
    request.flush({ ...saved, age: 26, updatedAt: 't1' }, { headers: { ETag: '"2"' } });
    expect([editor.message(), editor.form.getRawValue().updatedAt, editor.tracker.patch()]).toEqual(['Saved', 't1', { age: 27 }]);

    editor.save();
    http.expectOne('/api/customers/7').flush(null, { status: 500, statusText: 'Error' });
    expect([editor.message(), editor.tracker.patch()]).toEqual(['Not saved', { age: 27 }]);
    editor.form.controls.name.setValue('');
    editor.save();
    expect(editor.message()).toBe('Please correct the form');
    editor.undo();
    expect([editor.form.getRawValue().age, editor.form.getRawValue().name, editor.form.dirty]).toEqual([26, 'John', false]);
  });

  it('order editor: add, move, save with new ids and undo', () => {
    const lines = [{ id: 1, name: 'A', quantity: 1 }, { id: 2, name: 'B', quantity: 1 }];
    const editor = new OrderEditor(lines);
    editor.add('C');
    editor.move(1, 0);
    const submission = editor.tracker.prepare({ format: 'json-patch' });
    expect(submission.payload).toEqual([{ op: 'move', from: '/products/1', path: '/products/0' }, { op: 'add', path: '/products/2', value: { id: null, name: 'C', quantity: 1 } }]);
    const answer = (applyJson({ products: lines }, submission.payload) as { products: typeof lines }).products.map((l, i) => ({ ...l, id: l.id ?? i + 1 }));
    editor.saved(submission, answer);
    expect(editor.form.getRawValue().products.map((l) => l.id)).toEqual([2, 1, 3]);
    expect(editor.tracker.hasChanges()).toBe(false);
    editor.form.controls.products.clear();
    editor.undo();
    expect(editor.form.getRawValue().products).toEqual(answer);
  });

  it('shared configuration', () => {
    const form = new FormGroup({ email: new FormControl('A@x.com'), dateOfBirth: new FormControl<Date | null>(new Date('2000-01-02')), creditLimit: new FormControl(10) });
    const tracker = trackForm(form, customerPatchConfig);
    form.setValue({ email: 'a@x.com ', dateOfBirth: new Date('2000-01-02T05:00Z'), creditLimit: 10.001 });
    expect(tracker.hasChanges()).toBe(false);
    form.controls.dateOfBirth.setValue(new Date('2001-01-02'));
    expect(tracker.patch()).toEqual({ dateOfBirth: '2001-01-02' });
    expect(tracker.restoreValues().complete).toBe(true);
    expect(form.value.dateOfBirth).toEqual(new Date('2000-01-02'));
  });

  it('custom format, signal form and routes', () => {
    const person = createPersonEditor();
    person.form.controls.firstName.setValue('Jane');
    expect(person.apiPatch()).toEqual([{ op: 'replace', path: '/first_name', value: 'Jane' }]);
    const profile = createProfileEditor();
    profile.model.update((v) => ({ ...v, age: 26 }));
    expect([profile.canSave(), profile.tracker.patch()]).toEqual([true, { age: 26 }]);
    expect(routes[0]!.canDeactivate).toHaveLength(1);
  });
});
