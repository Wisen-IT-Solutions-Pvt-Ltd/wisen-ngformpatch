import { Component, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { trackForm, type FormPatchTracker } from 'wisen-ngformpatch';
import { Inspector } from './inspector';

interface Product {
  id: number;
  name: string;
  quantity: number;
  unitPrice: number;
}
const createRow = (p: Product) =>
  new FormGroup({
    id: new FormControl(p.id, { nonNullable: true }),
    name: new FormControl(p.name, { nonNullable: true }),
    quantity: new FormControl(p.quantity, { nonNullable: true }),
    unitPrice: new FormControl(p.unitPrice, { nonNullable: true }),
  });
const STRATEGIES = ['keyed', 'index', 'replace'] as const;

@Component({
  selector: 'pg-order',
  imports: [ReactiveFormsModule, Inspector],
  template: `
    <h2>Product order <small>FormArray strategies</small></h2>
    <div class="modes">
      @for (s of strategies; track s) {
        <button type="button" [class.on]="strategy() === s" (click)="strategy.set(s)">{{ s }}</button>
      }
    </div>
    <form [formGroup]="form"><table formArrayName="products">
      <tr><th>ID</th><th>Name</th><th>Quantity</th><th>Unit price</th><th></th></tr>
      @for (row of form.controls.products.controls; track row; let i = $index) {
        <tr [formGroupName]="i">
          <td>{{ row.value.id }}</td>
          <td><input aria-label="Name" formControlName="name" /></td>
          <td><input aria-label="Quantity" type="number" formControlName="quantity" /></td>
          <td><input aria-label="Unit price" type="number" formControlName="unitPrice" /></td>
          <td class="nowrap">
            <button type="button" aria-label="Move up" [disabled]="i === 0" (click)="up(i)">↑</button>
            <button type="button" aria-label="Remove" (click)="form.controls.products.removeAt(i)">✕</button>
          </td>
        </tr>
      }
    </table></form>
    <div class="actions">
      <button type="button" (click)="add()">Add product</button>
      <button type="button" (click)="restore()">Restore, with a row factory</button>
      <button type="button" (click)="commit()">Commit</button>
    </div>
    <pg-inspector [tracker]="trackers[strategy()]" />
  `,
})
export class OrderDemo {
  private nextId = 104;
  protected readonly strategies = STRATEGIES;
  protected readonly strategy = signal<(typeof STRATEGIES)[number]>('keyed');
  readonly form = new FormGroup({
    products: new FormArray(
      [
        { id: 101, name: 'Keyboard', quantity: 1, unitPrice: 1500 },
        { id: 102, name: 'Mouse', quantity: 2, unitPrice: 600 },
        { id: 103, name: 'Monitor', quantity: 1, unitPrice: 12000 },
      ].map(createRow),
    ),
  });
  /** Three trackers on the same form, one for each strategy. */
  protected readonly trackers: Record<(typeof STRATEGIES)[number], FormPatchTracker> = {
    keyed: trackForm(this.form, { arrays: { '/products': { strategy: 'keyed', key: 'id' } } }),
    index: trackForm(this.form, { arrayStrategy: 'index' }),
    replace: trackForm(this.form),
  };

  protected add(): void {
    this.form.controls.products.push(createRow({ id: this.nextId++, name: 'New', quantity: 1, unitPrice: 100 }));
  }
  protected up(i: number): void {
    const { products } = this.form.controls;
    const row = products.at(i);
    products.removeAt(i);
    products.insert(i - 1, row);
  }
  protected restore(): void {
    this.trackers.replace.restoreValues({ factories: { '/products/*': createRow } });
  }
  protected commit(): void {
    for (const s of STRATEGIES) this.trackers[s].commit();
  }
}
