import { Component } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, type AbstractControl } from '@angular/forms';
import { trackForm } from 'wisen-ngformpatch';
import { Inspector } from './inspector';

@Component({
  selector: 'pg-advanced',
  imports: [ReactiveFormsModule, Inspector],
  template: `
    <h2>Advanced <small>disabled, excluded and dynamic controls</small></h2>
    <form [formGroup]="form" class="fields">
      <label>Internal notes <small>excluded</small> <input formControlName="notes" /></label>
      <label>Password <small>never copied</small> <input type="password" autocomplete="off" formControlName="password" /></label>
      <label>Price <small>equal within 0.01</small> <input type="number" step="0.001" formControlName="price" /></label>
      <label>Discount <input type="number" formControlName="discount" /></label>
      <label>Middle name <input formControlName="middleName" /></label>
      @if (form.contains('nickname') || form.get('nickname')) {
        <label>Nickname <small>dynamic</small> <input formControlName="nickname" /></label>
      }
    </form>
    <div class="actions">
      <button type="button" (click)="toggle('discount')">{{ form.controls['discount']!.disabled ? 'Enable' : 'Disable' }} discount</button>
      <button type="button" (click)="form.controls['middleName']!.setValue(null)">Middle name = null</button>
      <button type="button" (click)="form.controls['nickname'] ? form.removeControl('nickname') : form.addControl('nickname', nickname('Johnny'))">Add or remove nickname</button>
      <button type="button" (click)="form.controls['price']!.setValue(99, { emitEvent: false })">Silent change (price 99)</button>
      <button type="button" (click)="tracker.refresh()">refresh()</button>
      <button type="button" (click)="tracker.restoreValues({ factories: { '/nickname': nickname } })">Restore</button>
    </div>
    <p class="muted">Try Merge Patch after "Middle name = null", or Partial JSON after removing the nickname: both refuse to guess.</p>
    <pg-inspector [tracker]="tracker" />
  `,
})
export class AdvancedDemo {
  readonly nickname = (value: string): AbstractControl => new FormControl(value, { nonNullable: true });
  readonly form = new FormGroup<Record<string, AbstractControl>>({
    notes: new FormControl('do not send'),
    password: new FormControl(''),
    price: new FormControl(10),
    discount: new FormControl(5),
    middleName: new FormControl('K'),
    nickname: this.nickname('Jo'),
  });
  readonly tracker = trackForm(this.form, {
    exclude: ['/notes'],
    omitFromSnapshot: ['/password'],
    fields: { '/price': { equal: (a: number, b: number) => Math.abs(a - b) < 0.01 } },
  });

  protected toggle(name: string): void {
    const control = this.form.controls[name]!;
    if (control.disabled) control.enable();
    else control.disable();
  }
}
