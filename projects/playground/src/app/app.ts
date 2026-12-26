import { Component } from '@angular/core';
import { AdvancedDemo } from './advanced';
import { CustomerDemo } from './customer';
import { OrderDemo } from './order';

@Component({
  selector: 'pg-root',
  imports: [CustomerDemo, OrderDemo, AdvancedDemo],
  template: `
    <h1>wisen-ngformpatch <small>playground</small></h1>
    <p class="tagline">Send only what changed.</p>
    <main>
      <section class="panel"><pg-customer /></section>
      <section class="panel"><pg-order /></section>
      <section class="panel"><pg-advanced /></section>
    </main>
  `,
})
export class App {}
