import type { Injector, Signal } from '@angular/core';
import type { AbstractControl } from '@angular/forms';
import type { Observable } from 'rxjs';
import type { ArrayChanges, DiffOptions, FormChange, FormDocument, FormPatchError, JsonMergePatch, JsonPatchOperation, JsonValue, PatchPayload } from 'wisen-ngformpatch/core';

/** Options that `provideFormPatch()` can set for a whole application or route. */
export interface FormPatchDefaults extends Pick<DiffOptions, 'arrayStrategy' | 'partialDeletion' | 'undefinedPolicy' | 'maxDepth' | 'maxNodes' | 'maxOperations'> {
  /**
   * `exclude` (default): a disabled control keeps its baseline value in every payload.
   * `include`: disabled controls are compared like enabled ones.
   */
  readonly disabledControls?: 'include' | 'exclude';
  /**
   * What to do with properties of an explicit baseline or server value that the form has no control for.
   * `ignore` (default) drops them; `track` keeps them, so they count as removed by the form.
   */
  readonly unknownBaselineFields?: 'ignore' | 'track';
  /** Default for `prepare()`: refuse an invalid or disabled form (NFP014). Default: false. */
  readonly requireValid?: boolean;
  /** Default for `prepare()`: with `requireValid`, accept pending async validators. Default: false. */
  readonly allowPending?: boolean;
}

/** Everything except the baseline; can be shared by several forms. */
export interface FormPatchOptions extends FormPatchDefaults, DiffOptions {
  /** `manual`: there is no baseline until `commit()` or `rebase()` is called. Default: `immediate`. */
  readonly captureBaseline?: 'immediate' | 'manual';
  /** Finds the `provideFormPatch()` defaults and the DestroyRef when there is no injection context. */
  readonly injector?: Injector;
}

export interface FormPatchConfig<T = unknown> extends FormPatchOptions {
  /** The saved value to compare with. Default: the value of the form when tracking starts. */
  readonly baseline?: T | FormDocument<T>;
}

export type FormPatchFormat = 'partial' | 'json-patch' | 'merge-patch';

export type FormPatchPayload<T, F extends FormPatchFormat> = F extends 'json-patch' ? readonly JsonPatchOperation[] : F extends 'merge-patch' ? JsonMergePatch : PatchPayload<T>;

export interface PrepareOptions<F extends FormPatchFormat = FormPatchFormat> {
  readonly format: F;
  readonly requireValid?: boolean;
  readonly allowPending?: boolean;
  /**
   * `partial` and `merge-patch`: paths that are sent although they did not change, such as `/id`.
   * Applies to excluded paths too. An unchanged form still gives an empty payload.
   */
  readonly alwaysInclude?: readonly string[];
  /** `json-patch`: paths whose baseline value the server must still have, sent first as `test` operations. */
  readonly testPaths?: readonly string[];
}

/** An immutable snapshot of what is being sent. Pass it to `accept()` after the request succeeded. */
export interface PreparedFormPatch<P = unknown> {
  /** Unique within its tracker. */
  readonly id: string;
  readonly format: FormPatchFormat;
  readonly contentType: 'application/json' | 'application/json-patch+json' | 'application/merge-patch+json';
  readonly payload: P;
  readonly hasChanges: boolean;
  readonly baselineRevision: number;
}

export type RestoreSkipReason =
  /** The form has no control for this path, and there is no factory for it. */
  | 'missing-control'
  /** The control was added after the baseline was taken. */
  | 'no-baseline'
  /** The array has a different number of items, and there is no factory for its items. */
  | 'array-length'
  /** The path was left out by `omitFromSnapshot`. */
  | 'not-in-snapshot'
  /** The field has `normalize`, holds a non-JSON value such as a Date, and has no `restore` function. */
  | 'needs-restore'
  /** The control and the baseline have different structures, or the path points inside the value of one control. */
  | 'incompatible';

export interface RestoreOptions {
  /** Restore only these paths and what is below them. No wildcards. */
  readonly paths?: readonly string[];
  /** Passed to Angular. Default: true. */
  readonly emitEvent?: boolean;
  /** Mark the selected controls pristine. Default: false. */
  readonly markPristine?: boolean;
  /** Mark the selected controls untouched. Default: false. */
  readonly markUntouched?: boolean;
  /**
   * Creates controls that no longer exist, by path. `'/products/*'` creates array items;
   * with it, surplus items are removed too.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the value type depends on the path
  readonly factories?: Readonly<Record<string, (value: any) => AbstractControl>>;
}

export interface RestoreResult {
  /** Paths of the controls that got a new value. */
  readonly restored: readonly string[];
  readonly skipped: readonly { readonly path: string; readonly reason: RestoreSkipReason }[];
  /** True when nothing was skipped. */
  readonly complete: boolean;
}

export interface AcceptOptions extends Pick<RestoreOptions, 'emitEvent' | 'factories'> {
  /** The body of the server's answer. Needs `response`. */
  readonly serverValue?: unknown;
  /** `full`: `serverValue` is the complete resource. `partial`: it has only some of the fields. */
  readonly response?: 'full' | 'partial';
  /** Write values the server changed into controls the user has not edited since. Default: false. */
  readonly updateForm?: boolean;
}

export interface SubmissionConflict {
  readonly path: string;
  readonly submitted: JsonValue | undefined;
  readonly server: JsonValue | undefined;
  readonly current: JsonValue | undefined;
}

export interface AcceptResult {
  /** The server and the user both changed these after the submission. The form keeps the user's value. */
  readonly conflicts: readonly SubmissionConflict[];
  /** The server changed these, but the form still shows the submitted value. */
  readonly serverChanges: readonly string[];
  /** Controls that `updateForm` changed. */
  readonly updated: readonly string[];
}

/** Without a type argument, this is the type of a tracker of any form. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- `unknown` would not accept specific trackers
export interface FormPatchTracker<T = any> {
  // Fresh queries: every call reads the form as it is now.

  /** The changed fields as partial JSON. Pass a type argument when `normalize` changes types. */
  patch<P = PatchPayload<T>>(): P;
  /** RFC 6902 operations. */
  jsonPatch(): readonly JsonPatchOperation[];
  /** RFC 7396 document. Throws NFP007 when null would have to be stored. */
  mergePatch(): JsonMergePatch;
  changes(): readonly FormChange[];
  changedPaths(): readonly string[];
  changeCount(): number;
  hasChanges(): boolean;
  /** True when the value at `path`, or anything below it, differs from the baseline. */
  hasChanged(path: string): boolean;
  getChange(path: string): FormChange | undefined;
  /** Added, removed and updated items of an array with the `keyed` strategy. Not a standard patch format. */
  arrayChanges(path: string): ArrayChanges;
  /** A copy of the baseline, with excluded and disabled fields. */
  getBaseline(): FormDocument<T>;
  /** A copy of the current value, normalized, with excluded and disabled fields. */
  getCurrent(): FormDocument<T>;
  /** A copy of what the resource will be after the update: the baseline plus every change that may be sent. */
  getTarget(): FormDocument<T>;

  /** Number that changes with every new baseline. */
  readonly baselineRevision: number;
  /** Makes the effective target the new baseline. Do not use it after a request; use `accept()`. */
  commit(): void;
  /** Sets a new baseline. Never changes the form. */
  rebase(value: T | FormDocument<T>): void;
  /** Writes the baseline into the existing controls. */
  restoreValues(options?: RestoreOptions): RestoreResult;

  /** Takes an immutable snapshot of the update, to send now and accept later. */
  prepare<F extends FormPatchFormat>(options: PrepareOptions<F>): PreparedFormPatch<FormPatchPayload<T, F>>;
  /** True while `accept()` would take this submission. */
  canAccept(submission: PreparedFormPatch): boolean;
  /** Makes what was submitted the new baseline. Later edits stay unsaved. */
  accept(submission: PreparedFormPatch, options?: AcceptOptions): AcceptResult;

  // Reactive state: updated by the events of the form.

  /** True as well while `errorSignal` is set. */
  readonly hasChangesSignal: Signal<boolean>;
  readonly changesSignal: Signal<readonly FormChange[]>;
  readonly changeCountSignal: Signal<number>;
  readonly changedPathsSignal: Signal<readonly string[]>;
  /** Why the changes cannot be determined, or null. */
  readonly errorSignal: Signal<FormPatchError | null>;
  /** Emits the current state first. Completes on `destroy()`. */
  readonly changes$: Observable<readonly FormChange[]>;
  readonly hasChanges$: Observable<boolean>;
  /** Updates the reactive state after silent changes (`emitEvent: false`, `onlySelf: true`). */
  refresh(): void;

  readonly destroyed: boolean;
  /** Ends the subscription and drops all snapshots. */
  destroy(): void;
}
