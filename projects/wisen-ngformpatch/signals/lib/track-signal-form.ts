import { untracked, type WritableSignal } from '@angular/core';
import { ɵTracker as Tracker, ɵshapeLike as shapeLike, type FormPatchConfig, type FormPatchTracker, type RestoreOptions, type ɵRestoreLog as RestoreLog, type ɵSource as Source } from 'wisen-ngformpatch';
import { FormPatchError, ɵisArr as isArr, ɵisObj as isObj, ɵjoin as join, ɵown as own, ɵReader as Reader, ɵsame as same, type ɵCursor as Cursor, type ɵDoc as Doc, type ɵSettings as Settings } from 'wisen-ngformpatch/core';

/**
 * Tracker of a model signal. The signals update by themselves; for an
 * Observable use `toObservable(tracker.changesSignal)`.
 */
export interface SignalFormPatchTracker<T> extends Omit<FormPatchTracker<T>, 'changes$' | 'hasChanges$' | 'restoreValues'> {
  /** Sets the model to the baseline, or only the selected paths. Restores removed and added properties too. */
  restoreValues(options?: Pick<RestoreOptions, 'paths'>): ReturnType<FormPatchTracker<T>['restoreValues']>;
}

/**
 * Tracks the model signal of an Angular Signal Form, or any other signal that
 * holds a plain object. It sees values only: hidden, disabled or invalid
 * fields are unknown to it, so list such fields in `exclude`.
 */
export function trackSignalForm<T extends object>(model: WritableSignal<T>, config: Omit<FormPatchConfig<NoInfer<T>>, 'disabledControls' | 'requireValid' | 'allowPending'> = {}): SignalFormPatchTracker<T> {
  for (const name of ['disabledControls', 'requireValid', 'allowPending']) {
    if (name in config) throw new FormPatchError('NFP011', `${name} needs form state, which a model signal does not have`);
  }
  return new Tracker<T>((_, settings) => new ModelSource(model, settings), config);
}

class ModelSource<T extends object> implements Source {
  constructor(
    private readonly model: WritableSignal<T>,
    private readonly settings: Settings,
  ) {}

  read(reader: Reader): Doc | undefined {
    return reader.copy(untracked(this.model), this.settings.root, '');
  }

  track(): void {
    this.model();
  }

  status(): string {
    return 'VALID';
  }

  shape(value: Doc, previous: Doc | undefined): Doc {
    return shapeLike(value, this.read(new Reader(this.settings)), previous, (doc) => (isArr(doc) ? { list: doc } : isObj(doc) ? { map: doc } : {}));
  }

  write(base: Doc, current: Doc | undefined, log: RestoreLog): void {
    const raw = untracked(this.model);
    const next = restored(raw, current, base, this.settings.root, '', log);
    if (next !== raw) this.model.set(next as T);
  }
}

/** The raw value with the selected parts set to the baseline. Undefined means "remove the property". */
function restored(raw: unknown, current: Doc | undefined, base: Doc | undefined, cursor: Cursor, path: string, log: RestoreLog): unknown {
  const selected = log.select(path);
  if (!selected) return raw;
  if (cursor.omit) {
    log.skip(path, 'not-in-snapshot');
    return raw;
  }
  if (base !== undefined && same(current, base)) return raw;
  const whole = !!cursor.field?.normalize;
  if (!whole && isObj(current) && isObj(base)) {
    const source = raw as Record<string, unknown>;
    const out = { ...source };
    let changed = false;
    for (const key of new Set([...Object.keys(current), ...Object.keys(base)])) {
      const value = restored(source[key], own(current, key), own(base, key), cursor.step(key), join(path, key), log);
      if (value === source[key]) continue;
      changed = true;
      if (value === undefined && !Object.hasOwn(base, key)) delete out[key];
      else out[key] = value;
    }
    return changed ? out : raw;
  }
  if (selected === 'below') {
    if (whole || !isArr(current) || !isArr(base) || current.length !== base.length) {
      log.skip(path, isArr(current) && isArr(base) ? 'array-length' : 'incompatible');
      return raw;
    }
    const items = (raw as unknown[]).map((item, i) => restored(item, current[i], base[i], cursor.step(i), join(path, i), log));
    return items.some((item, i) => item !== (raw as unknown[])[i]) ? items : raw;
  }
  if (base === undefined) {
    log.done(path);
    return undefined;
  }
  let out = raw;
  log.revive(base, cursor, path, (value) => (out = value));
  return out;
}
