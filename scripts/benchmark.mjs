// Speed, memory and payload size of the built package with real Angular forms.
// Every time is the median of several rounds; the whole run takes under a minute.
// Usage: npm run build && npm run benchmark
import '@angular/compiler';
import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';

if (!existsSync('dist/wisen-ngformpatch/package.json')) {
  console.error('Run `npm run build` first.');
  process.exit(1);
}
// The built root bundle imports 'wisen-ngformpatch/core'; resolve that to dist/ as well.
const { register } = await import('node:module');
register(
  'data:text/javascript,' +
    encodeURIComponent(`export const resolve = (s, c, next) => s.startsWith('wisen-ngformpatch') ? { url: new URL('fesm2022/' + s.replace('/', '-') + '.mjs', ${JSON.stringify(new URL('../dist/wisen-ngformpatch/', import.meta.url).href)}).href, shortCircuit: true } : next(s, c);`),
);
const { trackForm } = await import('wisen-ngformpatch');
const { createJsonPatch, createMergePatch, createPartialPatch } = await import('wisen-ngformpatch/core');

const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const round = (n) => +n.toPrecision(3);
/** Median milliseconds of one call. Fast functions are repeated within a round. */
function time(run, budgetMs = 120) {
  const once = performance.now();
  run();
  const repeat = Math.max(1, Math.floor(2 / Math.max(performance.now() - once, 0.001)));
  const times = [];
  const end = performance.now() + budgetMs;
  for (let i = 0; performance.now() < end || times.length < 9; i++) {
    const t = performance.now();
    for (let j = 0; j < repeat; j++) run();
    if (i >= 3) times.push((performance.now() - t) / repeat); // the first rounds warm up the JIT
  }
  return round(median(times));
}

const nn = (v) => new FormControl(v, { nonNullable: true });
const flat = (n) => new FormGroup(Object.fromEntries(Array.from({ length: n }, (_, i) => [`field${i}`, nn(`value ${i}`)])));
const deep = (depth) => new FormGroup({ a: nn(1), b: nn('x'), ...(depth > 1 ? { next: deep(depth - 1) } : {}) });
const row = (i) => new FormGroup({ id: nn(i), name: nn(`Product ${i}`), quantity: nn(1), price: nn(i * 1.5) });
const table = (n) => new FormGroup({ rows: new FormArray(Array.from({ length: n }, (_, i) => row(i))) });
const keyed = { arrays: { '/rows': { strategy: 'keyed', key: 'id' } } };
const firstLeaf = (form) => Object.values(form.controls)[0];
const editRow = (form) => form.controls.rows.at(form.controls.rows.length >> 1).controls.quantity.setValue(9);

const cases = [
  { name: '10 fields', make: () => flat(10), one: (f) => firstLeaf(f).setValue('new') },
  { name: '100 fields', make: () => flat(100), one: (f) => firstLeaf(f).setValue('new') },
  { name: '1,000 fields', make: () => flat(1000), one: (f) => firstLeaf(f).setValue('new') },
  { name: '5,000 fields', make: () => flat(5000), one: (f) => firstLeaf(f).setValue('new') },
  { name: '20 nested groups', make: () => deep(20), one: (f) => f.controls.a.setValue(2) },
  { name: 'array, 100 rows, keyed', make: () => table(100), one: editRow, config: keyed },
  { name: 'array, 1,000 rows, keyed', make: () => table(1000), one: editRow, config: keyed },
];
const forms = cases.map(({ name, make, one, config }) => {
  const form = make();
  const tracker = trackForm(form, config);
  const result = { form: name, trackForm: time(() => trackForm(form, config)), unchanged: time(() => tracker.hasChanges()) };
  one(form);
  result.patch = time(() => tracker.patch());
  result.jsonPatch = time(() => tracker.jsonPatch());
  result.mergePatch = time(() => tracker.mergePatch());
  const text = (v) => JSON.stringify(v).length;
  result.bytes = { full: text(tracker.getCurrent()), partial: text(tracker.patch()), jsonPatch: text(tracker.jsonPatch()) };
  return result;
});

// Many changes at once, and structural changes of a keyed array.
const many = flat(1000);
const manyTracker = trackForm(many);
Object.values(many.controls).forEach((c, i) => i % 2 && c.setValue('new'));
const shuffled = table(1000);
const shuffledTracker = trackForm(shuffled, keyed);
const { rows } = shuffled.controls;
for (let i = 0; i < 50; i++) rows.removeAt((i * 37) % rows.length);
for (let i = 0; i < 50; i++) rows.insert((i * 53) % rows.length, row(5000 + i));
for (let i = 0; i < 20; i++) {
  const control = rows.at((i * 71) % rows.length);
  rows.removeAt(rows.controls.indexOf(control));
  rows.insert((i * 13) % rows.length, control);
}
const reversed = table(1000);
const reversedTracker = trackForm(reversed, keyed);
const controls = [...reversed.controls.rows.controls].reverse();
reversed.controls.rows.clear();
controls.forEach((c) => reversed.controls.rows.push(c));

// Reactive updates: setValue() alone, and with the state read after each event.
const live = flat(100);
const field = firstLeaf(live);
let n = 0;
const alone = time(() => field.setValue(`${n++}`));
const liveTracker = trackForm(live);
liveTracker.hasChangesSignal();
const subscribed = time(() => field.setValue(`${n++}`));
const observed = time(() => (field.setValue(`${n++}`), liveTracker.changesSignal()));

const a = { rows: Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `Product ${i}`, quantity: 1 })) };
const b = structuredClone(a);
b.rows[500].quantity = 2;
const more = {
  'patch(), 500 of 1,000 fields changed': time(() => manyTracker.patch()),
  'jsonPatch(), 1,000 rows: 50 removed, 50 added, 20 moved': time(() => shuffledTracker.jsonPatch()),
  'jsonPatch(), 1,000 rows reversed': time(() => reversedTracker.jsonPatch()),
  'commit(), 1,000 fields': time(() => (many.controls.field0.setValue(`${n++}`), manyTracker.commit())),
  'setValue(), 100 fields, no tracker': alone,
  'setValue(), 100 fields, tracker subscribed': subscribed,
  'setValue(), 100 fields, changesSignal read each time': observed,
  'pure createPartialPatch(), 1,000 objects': time(() => createPartialPatch(a, b)),
  'pure createJsonPatch() by index, 1,000 objects': time(() => createJsonPatch(a, b, { arrayStrategy: 'index' })),
  'pure createMergePatch(), 1,000 objects': time(() => createMergePatch(a, b)),
};

const memory = {};
if (globalThis.gc) {
  const used = () => (globalThis.gc(), globalThis.gc(), process.memoryUsage().heapUsed);
  const forMemory = flat(1000);
  let before = used();
  const trackers = Array.from({ length: 50 }, () => trackForm(forMemory));
  memory['KB per tracker of 1,000 fields'] = round((used() - before) / 50 / 1024);
  const one = trackers[0];
  before = used();
  for (let i = 0; i < 2000; i++) {
    forMemory.controls.field0.setValue(`${i}`);
    one.accept(one.prepare({ format: 'json-patch' }));
  }
  memory['KB growth after 2,000 prepare/accept cycles'] = round((used() - before) / 1024);
}

console.table(forms.map(({ bytes, ...r }) => ({ ...r, 'full B': bytes.full, 'partial B': bytes.partial, 'jsonPatch B': bytes.jsonPatch })));
console.table(more);
console.table(memory);
mkdirSync('reports', { recursive: true });
writeFileSync(
  'reports/benchmark.json',
  JSON.stringify({ measuredAt: new Date().toISOString(), unit: 'median milliseconds per call', node: process.version, angular: JSON.parse(readFileSync('node_modules/@angular/core/package.json', 'utf8')).version, cpu: cpus()[0].model, forms, more, memory }, null, 2) + '\n',
);
