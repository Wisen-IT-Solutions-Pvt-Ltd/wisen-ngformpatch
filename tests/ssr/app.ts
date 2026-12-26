import { Component, InjectionToken, inject, provideZonelessChangeDetection, type ApplicationConfig } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { provideClientHydration } from '@angular/platform-browser';
import { provideFormPatch, trackForm } from 'wisen-ngformpatch';
import { warnBeforeUnload } from 'wisen-ngformpatch/router';

export const USER = new InjectionToken<{ name: string; delay: number }>('USER');

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule],
  template: '<form [formGroup]="form"><input formControlName="name"></form><p>{{ tracker.changedPathsSignal().join() || "saved" }}</p><button (click)="rename()">x</button>',
})
export class App {
  readonly user = inject(USER);
  readonly form = new FormGroup({ name: new FormControl(this.user.name, { nonNullable: true }), pin: new FormControl('SSR-SECRET', { nonNullable: true }) });
  readonly tracker = trackForm(this.form);

  constructor() {
    warnBeforeUnload(this.tracker);
    if (this.user.name === 'bob') this.form.controls.pin.setValue('0');
  }

  rename(): void {
    this.form.controls.name.setValue('renamed');
  }
}

export const appConfig = (user: { name: string; delay: number }): ApplicationConfig => ({
  providers: [provideZonelessChangeDetection(), provideClientHydration(), { provide: USER, useValue: user }, provideFormPatch({ maxDepth: 10 })],
});
