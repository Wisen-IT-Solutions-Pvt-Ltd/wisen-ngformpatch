import { DestroyRef, Injector, computed, inject, signal, untracked, type Signal } from '@angular/core';
import { type Observable, Subject, defer, distinctUntilChanged, map, startWith, type Unsubscribable } from 'rxjs';
import {
  FormPatchError,
  ɵFREE as FREE,
  ɵHIDDEN as HIDDEN,
  ɵReader as Reader,
  ɵTargeting as Targeting,
  ɵat as at,
  ɵcheckOptions as checkOptions,
  ɵdeepFreeze as deepFreeze,
  ɵisArr as isArr,
  ɵisObj as isObj,
  ɵoutput as output,
  ɵparsePointer as parsePointer,
  ɵrefuseNulls as refuseNulls,
  ɵsame as same,
  ɵtoArrayChanges as toArrayChanges,
  ɵtoChanges as toChanges,
  ɵtoJsonPatch as toJsonPatch,
  ɵtoMergePatch as toMergePatch,
  ɵtoPartial as toPartial,
  type ArrayChanges,
  type FormChange,
  type FormDocument,
  type JsonMergePatch,
  type JsonPatchOperation,
  type JsonValue,
  type PatchPayload,
  type ɵDoc as Doc,
  type ɵSettings as Settings,
} from 'wisen-ngformpatch/core';
import type {
  AcceptOptions,
  AcceptResult,
  FormPatchConfig,
  FormPatchFormat,
  FormPatchPayload,
  FormPatchTracker,
  PrepareOptions,
  PreparedFormPatch,
  RestoreOptions,
  RestoreResult,
  SubmissionConflict,
} from './models';
import { FORM_PATCH_DEFAULTS, checkConfig } from './config';
import { RestoreLog, type Source } from './source';

interface State {
  readonly dirty: boolean;
  readonly changes: readonly FormChange[];
  readonly error: FormPatchError | null;
}
const CLEAN: State = { dirty: false, changes: [], error: null };

const CONTENT_TYPES = {
  partial: 'application/json',
  'json-patch': 'application/json-patch+json',
  'merge-patch': 'application/merge-patch+json',
} as const;

const defined = <T extends object>(config: T): T => Object.fromEntries(Object.entries(config).filter(([, v]) => v !== undefined)) as T;

/** The injector of the caller, or null outside an injection context. */
function currentInjector(): Injector | null {
  try {
    return inject(Injector);
  } catch {
    return null;
  }
}

/** Shared by `trackForm()` and `trackSignalForm()`. */
export class Tracker<T> implements FormPatchTracker<T> {
  private readonly config: FormPatchConfig;
  private readonly settings: Settings;
  private readonly source: Source;
  /** Fields seen with a non-JSON value; see Reader. */
  private readonly converted = new Set<object>();
  private readonly submissions = new WeakMap<object, { target: Doc; revision: number; accepted: boolean }>();
  private readonly version = signal(0);
  private readonly tick = new Subject<void>();
  private readonly offDestroy: (() => void) | undefined;
  private subscription: Unsubscribable | undefined;
  private base: Doc | undefined;
  private revision = 0;
  private count = 0;
  private isDestroyed = false;

  constructor(source: (config: FormPatchConfig, settings: Settings) => Source, config: FormPatchConfig) {
    const injector = config.injector ?? currentInjector();
    this.config = { ...injector?.get(FORM_PATCH_DEFAULTS, null), ...defined(config) };
    this.settings = checkConfig(this.config);
    this.source = source(this.config, this.settings);
    if (this.config.baseline !== undefined) this.base = this.readServer(this.config.baseline, undefined);
    else if (this.config.captureBaseline !== 'manual') this.base = this.read(this.reader());
    this.offDestroy = injector?.get(DestroyRef, null)?.onDestroy(() => this.destroy());
  }

  // --- Reading -------------------------------------------------------------

  private reader(): Reader {
    return new Reader(this.settings, this.converted);
  }

  private read(reader: Reader): Doc {
    const doc = this.source.read(reader);
    if (doc === undefined) throw new FormPatchError('NFP001', 'The form value is undefined', '');
    return doc;
  }

  private readServer(value: unknown, previous: Doc | undefined): Doc {
    let doc: Doc | undefined;
    try {
      doc = this.reader().copy(value, this.settings.root, '');
    } catch (cause) {
      const inner = cause instanceof FormPatchError ? cause : undefined;
      throw new FormPatchError('NFP003', `The baseline cannot be used. ${inner?.message ?? ''}`, inner?.path, { cause });
    }
    if (doc === undefined) throw new FormPatchError('NFP003', 'The baseline is undefined');
    return this.config.unknownBaselineFields === 'track' ? doc : this.source.shape(doc, previous);
  }

  private alive(): void {
    if (this.isDestroyed) throw new FormPatchError('NFP016', 'This tracker was destroyed, usually together with its component. Create a new one with trackForm()');
  }

  private baseline(): Doc {
    this.alive();
    if (this.base === undefined) throw new FormPatchError('NFP018', 'There is no baseline yet. Call commit() or rebase() first');
    return this.base;
  }

  private compare(): { base: Doc; current: Doc; target: Doc; problem: FormPatchError | undefined } {
    const base = this.baseline();
    const reader = this.reader();
    const current = this.read(reader);
    const targeting = new Targeting(this.settings, reader.disabled);
    const target = targeting.run(base, current);
    // Without a change there is nothing that could be sent wrongly.
    return { base, current, target, problem: target === base ? undefined : targeting.problem };
  }

  private compared(): { base: Doc; current: Doc; target: Doc } {
    const result = this.compare();
    if (result.problem) throw result.problem;
    return result;
  }

  private payload(format: FormPatchFormat, base: Doc, target: Doc): unknown {
    return { partial: toPartial, 'json-patch': toJsonPatch, 'merge-patch': toMergePatch }[format](base, target, this.settings);
  }

  patch<P = PatchPayload<T>>(): P {
    const { base, target } = this.compared();
    return this.payload('partial', base, target) as P;
  }

  jsonPatch(): readonly JsonPatchOperation[] {
    const { base, target } = this.compared();
    return this.payload('json-patch', base, target) as JsonPatchOperation[];
  }

  mergePatch(): JsonMergePatch {
    const { base, target } = this.compared();
    return this.payload('merge-patch', base, target) as JsonMergePatch;
  }

  changes(): readonly FormChange[] {
    const { base, target } = this.compared();
    return deepFreeze(toChanges(base, target, this.settings));
  }

  changedPaths(): readonly string[] {
    return this.changes().map((c) => c.path);
  }

  changeCount(): number {
    return this.changes().length;
  }

  hasChanges(): boolean {
    const { base, target } = this.compare();
    return base !== target;
  }

  hasChanged(path: string): boolean {
    return !!this.getChange(path);
  }

  getChange(path: string): FormChange | undefined {
    const keys = parsePointer(path);
    const { base, target } = this.compared();
    const before = at(base, keys);
    const now = at(target, keys);
    if (same(before, now)) return undefined;
    const cursor = keys.reduce((c, k) => c.step(k), this.settings.root);
    const value = (doc: Doc): JsonValue => output(doc, cursor, path, false);
    return deepFreeze<FormChange>(
      before === undefined
        ? { kind: 'added', path, currentValue: value(now!) }
        : now === undefined
          ? { kind: 'removed', path, previousValue: value(before) }
          : { kind: 'modified', path, previousValue: value(before), currentValue: value(now) },
    );
  }

  arrayChanges(path: string): ArrayChanges {
    const keys = parsePointer(path);
    const cursor = keys.reduce((c, k) => c.step(k), this.settings.root);
    if (cursor.array?.strategy !== 'keyed') throw new FormPatchError('NFP011', "arrayChanges() needs strategy 'keyed' for this path", path);
    const { base, target } = this.compared();
    const before = at(base, keys) ?? [];
    const now = at(target, keys) ?? [];
    const result = isArr(before) && isArr(now) ? toArrayChanges(before, now, cursor, path, this.settings) : undefined;
    if (!result) throw new FormPatchError('NFP012', 'The items of this array cannot be matched by key', path);
    return deepFreeze(result);
  }

  private copy(doc: Doc): FormDocument<T> {
    return output(doc, FREE, '', false) as FormDocument<T>;
  }

  getBaseline(): FormDocument<T> {
    return this.copy(this.baseline());
  }

  getCurrent(): FormDocument<T> {
    this.alive();
    return this.copy(this.read(this.reader()));
  }

  getTarget(): FormDocument<T> {
    return this.copy(this.compared().target);
  }

  // --- Baseline ------------------------------------------------------------

  get baselineRevision(): number {
    return this.revision;
  }

  private setBase(base: Doc): void {
    if (base === this.base) return;
    this.base = base;
    this.revision++;
    this.refresh();
  }

  commit(): void {
    this.alive();
    this.setBase(this.base === undefined ? this.read(this.reader()) : this.compared().target);
  }

  rebase(value: T | FormDocument<T>): void {
    this.alive();
    this.setBase(this.readServer(value, this.base));
  }

  restoreValues(options: RestoreOptions = {}): RestoreResult {
    return this.restoreFrom(this.baseline(), options);
  }

  private restoreFrom(base: Doc, options: RestoreOptions): RestoreResult {
    checkOptions(options, ['paths', 'factories'], { emitEvent: [true, false], markPristine: [true, false], markUntouched: [true, false] });
    let current: Doc | undefined;
    try {
      current = this.source.read(this.reader()); // also finds out which fields hold non-JSON values
    } catch {
      // A value that cannot be read is a good reason to restore it.
    }
    const log = new RestoreLog(options, this.converted);
    this.source.write(base, current, log);
    this.refresh();
    return log.result();
  }

  // --- Submissions ---------------------------------------------------------

  prepare<F extends FormPatchFormat>(options: PrepareOptions<F>): PreparedFormPatch<FormPatchPayload<T, F>> {
    const format: FormPatchFormat = options.format;
    checkOptions(options, ['alwaysInclude', 'testPaths'], { format: Object.keys(CONTENT_TYPES), requireValid: [true, false], allowPending: [true, false] });
    if (!format || (format === 'json-patch' ? options.alwaysInclude : options.testPaths)) {
      throw new FormPatchError('NFP011', "prepare() needs a format. alwaysInclude works with 'partial' and 'merge-patch', testPaths with 'json-patch'");
    }
    [...(options.alwaysInclude ?? []), ...(options.testPaths ?? [])].forEach(parsePointer);
    this.alive();
    if (options.requireValid ?? this.config.requireValid) {
      const status = this.source.status();
      if (status !== 'VALID' && !(status === 'PENDING' && (options.allowPending ?? this.config.allowPending))) {
        throw new FormPatchValidationError(status as 'INVALID' | 'PENDING' | 'DISABLED');
      }
    }
    const { base, target } = this.compared();
    const payload = this.payload(format, base, target);
    const hasChanges = base !== target;
    if (hasChanges) {
      for (const path of options.alwaysInclude ?? []) include(payload, target, path, format === 'merge-patch');
      const tests = (options.testPaths ?? []).map((path) => ({ op: 'test' as const, path, value: readAt(base, path) }));
      if (tests.length) (payload as JsonPatchOperation[]).unshift(...tests);
    }
    const submission = deepFreeze({
      id: `${this.revision}-${++this.count}`,
      format,
      contentType: CONTENT_TYPES[format],
      payload: payload as FormPatchPayload<T, F>,
      hasChanges,
      baselineRevision: this.revision,
    });
    this.submissions.set(submission, { target, revision: this.revision, accepted: false });
    return submission;
  }

  canAccept(submission: PreparedFormPatch): boolean {
    const token = this.submissions.get(submission);
    return !this.isDestroyed && !!token && !token.accepted && token.revision === this.revision;
  }

  accept(submission: PreparedFormPatch, options: AcceptOptions = {}): AcceptResult {
    this.alive();
    checkOptions(options, ['serverValue', 'factories'], { response: ['full', 'partial'], updateForm: [true, false], emitEvent: [true, false] });
    const token = this.submissions.get(submission);
    if (!token) throw new FormPatchError('NFP021', 'This submission was not prepared by this tracker');
    if (token.accepted) throw new FormPatchError('NFP020', 'This submission was already accepted');
    if (token.revision !== this.revision) {
      throw new FormPatchError('NFP013', 'The baseline changed after this submission was prepared. Load the resource again and call rebase()');
    }
    const { target } = token;
    if (options.serverValue === undefined) {
      if (options.response ?? options.updateForm) throw new FormPatchError('NFP011', 'response and updateForm need a serverValue');
      token.accepted = true;
      this.setBase(target);
      return { conflicts: [], serverChanges: [], updated: [] };
    }
    if (!options.response) throw new FormPatchError('NFP011', "Say what serverValue is: response: 'full' or 'partial'");

    // Everything that can fail comes before the first change of state.
    const answer = this.readServer(options.serverValue, target);
    const server = options.response === 'full' ? answer : overlay(target, answer);
    const current = this.read(this.reader());
    const conflicts: SubmissionConflict[] = [];
    const untouched: string[] = [];
    for (const { path } of toChanges(target, server, { ...this.settings, root: FREE, arrayStrategy: 'replace' })) {
      const keys = parsePointer(path);
      const now = at(current, keys);
      if (same(now, at(server, keys))) continue;
      if (same(now, at(target, keys))) untouched.push(path);
      else {
        const read = (doc: Doc): JsonValue | undefined => {
          const value = at(doc, keys);
          return value === undefined ? undefined : output(value, FREE, path, false);
        };
        conflicts.push({ path, submitted: read(target), server: read(server), current: read(current) });
      }
    }
    token.accepted = true;
    this.setBase(server);
    let updated: readonly string[] = [];
    let serverChanges = untouched;
    if (options.updateForm && untouched.length) {
      const { emitEvent = true, factories = {} } = options;
      const result = this.restoreFrom(server, { paths: untouched, emitEvent, factories });
      updated = result.restored;
      serverChanges = untouched.filter((p) => result.skipped.some((s) => s.path === p || s.path.startsWith(p + '/')));
    }
    return deepFreeze({ conflicts, serverChanges, updated });
  }

  // --- Reactive state ------------------------------------------------------

  private readonly state = computed((): State => {
    this.version();
    this.source.track?.();
    return untracked(() => {
      if (this.isDestroyed || this.base === undefined) return CLEAN;
      try {
        const { base, target, problem } = this.compare();
        if (problem) return { dirty: true, changes: [], error: problem };
        return base === target ? CLEAN : { dirty: true, changes: deepFreeze(toChanges(base, target, this.settings)), error: null };
      } catch (error) {
        if (error instanceof FormPatchError) return { dirty: true, changes: [], error };
        throw error;
      }
    });
  });

  /** Subscribes to the form on first use, so that trackers without reactive readers cost nothing. */
  private live(): State {
    if (!this.isDestroyed) {
      this.subscription ??= untracked(() => this.source.connect?.(() => this.refresh()));
    }
    return this.state();
  }

  readonly hasChangesSignal: Signal<boolean> = computed(() => this.live().dirty);
  readonly changesSignal: Signal<readonly FormChange[]> = computed(() => this.live().changes);
  readonly changeCountSignal: Signal<number> = computed(() => this.live().changes.length);
  readonly changedPathsSignal: Signal<readonly string[]> = computed(() => this.live().changes.map((c) => c.path));
  readonly errorSignal: Signal<FormPatchError | null> = computed(() => this.live().error);

  private observe<V>(read: () => V): Observable<V> {
    return defer(() => this.tick.pipe(startWith(undefined), map(() => untracked(read)), distinctUntilChanged()));
  }
  readonly changes$: Observable<readonly FormChange[]> = this.observe(this.changesSignal);
  readonly hasChanges$: Observable<boolean> = this.observe(this.hasChangesSignal);

  refresh(): void {
    if (this.isDestroyed) return;
    this.version.update((v) => v + 1);
    this.tick.next();
  }

  get destroyed(): boolean {
    return this.isDestroyed;
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.offDestroy?.();
    this.subscription?.unsubscribe();
    this.tick.complete();
    this.base = undefined;
    this.converted.clear();
  }
}

/** Thrown by `prepare({ requireValid: true })`. */
export class FormPatchValidationError extends FormPatchError {
  override readonly name = 'FormPatchValidationError';

  constructor(readonly status: 'INVALID' | 'PENDING' | 'DISABLED') {
    super(
      'NFP014',
      status === 'PENDING'
        ? 'Async validators are still running. Wait for them, or set allowPending: true'
        : status === 'DISABLED'
          ? 'The whole form is disabled, so Angular did not validate it'
          : 'The form is invalid',
    );
  }
}

/** Members of `patch` win; objects are merged, everything else is replaced. */
function overlay(doc: Doc, patch: Doc): Doc {
  if (!isObj(doc) || !isObj(patch)) return patch;
  const out: Record<string, Doc> = { ...doc };
  for (const key of Object.keys(patch)) out[key] = Object.hasOwn(doc, key) ? overlay(doc[key]!, patch[key]!) : patch[key]!;
  return Object.freeze(out);
}

function readAt(doc: Doc, path: string, check?: (value: Doc) => void): JsonValue {
  const value = at(doc, parsePointer(path));
  if (value === undefined || value === HIDDEN) throw new FormPatchError('NFP012', 'There is no value at this path', path);
  check?.(value);
  return output(value, FREE, path, true);
}

/** Adds an unchanged value to a partial document. */
function include(payload: unknown, target: Doc, path: string, merge: boolean): void {
  // In a merge patch, null means "delete", at any level.
  const value = readAt(target, path, (doc) => merge && refuseNulls({ '': doc }, path));
  const keys = parsePointer(path);
  if (!keys.length || !keys.every((_, i) => isObj(at(target, keys.slice(0, i))))) {
    throw new FormPatchError('NFP011', 'alwaysInclude works for object members only, not inside arrays', path);
  }
  const last = keys.pop()!;
  let node = payload as Record<string, unknown>;
  for (const key of keys) node = (Object.hasOwn(node, key) ? node[key] : (node[key] = {})) as Record<string, unknown>;
  if (!Object.hasOwn(node, last)) node[last] = value;
}
