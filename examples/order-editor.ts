import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { trackForm } from 'wisen-ngformpatch';

export interface Line {
  id: number | null;
  name: string;
  quantity: number;
}

export const createLine = (line: Line) =>
  new FormGroup({
    id: new FormControl(line.id),
    name: new FormControl(line.name, { nonNullable: true }),
    quantity: new FormControl(line.quantity, { nonNullable: true }),
  });

export class OrderEditor {
  readonly form: FormGroup<{ products: FormArray<ReturnType<typeof createLine>> }>;
  readonly tracker;

  constructor(lines: Line[]) {
    this.form = new FormGroup({ products: new FormArray(lines.map(createLine)) });
    this.tracker = trackForm(this.form, {
      arrays: { '/products': { strategy: 'keyed', key: 'id', allowNewWithoutKey: true } },
    });
  }

  add(name: string): void {
    this.form.controls.products.push(createLine({ id: null, name, quantity: 1 }));
  }

  move(from: number, to: number): void {
    const { products } = this.form.controls;
    const line = products.at(from);
    products.removeAt(from);
    products.insert(to, line);
  }

  /** After saving, the server returns the lines with their new ids. */
  saved(submission: ReturnType<typeof this.tracker.prepare>, products: Line[]): void {
    this.tracker.accept(submission, { serverValue: { products }, response: 'partial', updateForm: true, factories: { '/products/*': createLine } });
  }

  undo(): void {
    this.tracker.restoreValues({ factories: { '/products/*': createLine } });
  }
}
