import { Injectable, inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { createUnsavedChangesGuard } from 'wisen-ngformpatch/router';
import { CustomerEditor } from './customer-editor';

/** Replace this with your dialog. */
@Injectable({ providedIn: 'root' })
export class ConfirmDialog {
  ask(question: string): Promise<boolean> {
    return Promise.resolve(!question);
  }
}

export const routes: Routes = [
  {
    path: 'customers/:id/edit',
    component: CustomerEditor,
    canDeactivate: [
      createUnsavedChangesGuard<CustomerEditor>(
        (component) => component.tracker,
        ({ component }) => inject(ConfirmDialog).ask(`Discard ${component.tracker.changeCount()} changes?`),
      ),
    ],
  },
];
