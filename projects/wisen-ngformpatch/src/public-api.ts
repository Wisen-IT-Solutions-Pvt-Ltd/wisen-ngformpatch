export { trackForm, type FormValue } from './lib/track-form';
export { definePatchConfig, provideFormPatch } from './lib/providers';
export { FormPatchValidationError } from './lib/tracker';
export type {
  AcceptOptions,
  AcceptResult,
  FormPatchConfig,
  FormPatchDefaults,
  FormPatchFormat,
  FormPatchOptions,
  FormPatchPayload,
  FormPatchTracker,
  PrepareOptions,
  PreparedFormPatch,
  RestoreOptions,
  RestoreResult,
  RestoreSkipReason,
  SubmissionConflict,
} from './lib/models';

export { FormPatchError } from 'wisen-ngformpatch/core';
export type {
  ArrayChanges,
  ArrayDiffOptions,
  ArrayDiffStrategy,
  FieldPatchOptions,
  FormChange,
  FormDocument,
  FormPatchErrorCode,
  JsonMergePatch,
  JsonPatchOperation,
  JsonValue,
  PatchPayload,
} from 'wisen-ngformpatch/core';

// Shared with the signals entry point. Not part of the public API.
export { Tracker as ɵTracker } from './lib/tracker';
export { shapeLike as ɵshapeLike, type RestoreLog as ɵRestoreLog, type Source as ɵSource } from './lib/source';
