import { FormArray, FormGroup, ValueChangeEvent, type AbstractControl } from '@angular/forms';
import { filter } from 'rxjs';
import {
  FormPatchError,
  ɵHIDDEN as HIDDEN,
  ɵROOT as ROOT,
  ɵReader as Reader,
  ɵassertItem as assertItem,
  ɵassertSafeKey as assertSafeKey,
  ɵisArr as isArr,
  ɵisObj as isObj,
  ɵjoin as join,
  ɵnoUndefinedItem as noUndefinedItem,
  ɵown as own,
  ɵparsePointer as parsePointer,
  ɵsame as same,
  type ɵCursor as Cursor,
  type ɵDoc as Doc,
  type ɵSettings as Settings,
} from 'wisen-ngformpatch/core';
import { shapeLike, type RestoreLog, type Source } from './source';

type Group = FormGroup<Record<string, AbstractControl>>;
const isGroup = (c: AbstractControl): c is Group => c instanceof FormGroup;
const isArray = (c: AbstractControl): c is FormArray<AbstractControl> => c instanceof FormArray;

/** Reads and writes Reactive Forms, through public control APIs only. */
export class FormSource implements Source {
  private reader!: Reader;

  constructor(
    private readonly form: AbstractControl,
    private readonly settings: Settings,
    private readonly skipDisabled: boolean,
  ) {}

  read(reader: Reader): Doc | undefined {
    this.reader = reader;
    if (!isGroup(this.form)) this.markDisabled(this.form, ROOT, 0);
    return this.readControl(this.form, reader.settings.root, '', 0);
  }

  /**
   * Groups are not marked: Angular disables a group when all its controls are
   * disabled, and a control removed from such a group must still be noticed.
   */
  private markDisabled(control: AbstractControl, parent: object, key: string | number): void {
    if (!this.skipDisabled || !control.disabled || isGroup(control)) return;
    const keys = this.reader.disabled.get(parent);
    if (keys) keys.add(key);
    else this.reader.disabled.set(parent, new Set([key]));
  }

  private readControl(control: AbstractControl, cursor: Cursor, path: string, depth: number): Doc | undefined {
    const group = isGroup(control);
    if (!group && !isArray(control)) return this.reader.copy(control.value, cursor, path, depth);
    if (cursor.field?.normalize) throw new FormPatchError('NFP011', 'normalize works on the value of one control, not on a FormGroup or FormArray', path);
    this.reader.enter(depth, path);
    if (group) {
      const out: Record<string, Doc> = {};
      for (const key of Object.keys(control.controls)) {
        const at = join(path, key);
        assertSafeKey(key, at);
        const child = control.controls[key]!;
        const value = this.readControl(child, cursor.step(key), at, depth + 1);
        if (value === undefined) continue;
        out[key] = value;
        this.markDisabled(child, out, key);
      }
      return Object.freeze(out);
    }
    const out: Doc[] = [];
    control.controls.forEach((child, i) => {
      const at = join(path, i);
      const next = cursor.step(i);
      assertItem(next, at);
      const value = this.readControl(child, next, at, depth + 1);
      out.push(value === undefined ? noUndefinedItem(at) : value);
      this.markDisabled(child, out, i);
    });
    return Object.freeze(out);
  }

  shape(value: Doc, previous: Doc | undefined): Doc {
    return shapeLike(value, this.form, previous, (c) => (isGroup(c) ? { map: c.controls } : isArray(c) ? { list: c.controls } : {}));
  }

  status(): string {
    return this.form.status;
  }

  connect(notify: () => void): { unsubscribe(): void } {
    return this.form.events.pipe(filter((e) => e instanceof ValueChangeEvent)).subscribe(notify);
  }

  write(base: Doc, _current: Doc | undefined, log: RestoreLog): void {
    this.writeControl(this.form, base, this.settings.root, '', log);
  }

  private writeControl(control: AbstractControl, base: Doc, cursor: Cursor, path: string, log: RestoreLog): void {
    const selected = log.select(path);
    if (!selected) return;
    if (base === HIDDEN) return log.skip(path, 'not-in-snapshot');
    const { emitEvent = true, factories } = log.options;
    const create = (at: string): ((value: unknown) => AbstractControl) | undefined => {
      const keys = parsePointer(at);
      return Object.entries(factories ?? {}).find(([p]) => {
        const pattern = parsePointer(p);
        return pattern.length === keys.length && pattern.every((k, i) => k === '*' || k === keys[i]);
      })?.[1];
    };

    if (isGroup(control) && isObj(base)) {
      for (const key of Object.keys(control.controls)) {
        const at = join(path, key);
        const value = own(base, key);
        if (value !== undefined) this.writeControl(control.controls[key]!, value, cursor.step(key), at, log);
        else if (log.select(at)) log.skip(at, 'no-baseline');
      }
      for (const key of Object.keys(base)) {
        const at = join(path, key);
        if (Object.hasOwn(control.controls, key) || !log.select(at)) continue;
        const factory = create(at);
        if (factory) log.revive(base[key]!, cursor.step(key), at, (value) => control.setControl(key, factory(value), { emitEvent }));
        else log.skip(at, 'missing-control');
      }
    } else if (isArray(control) && isArr(base)) {
      const factory = create(join(path, '*'));
      if (control.length !== base.length) {
        if (!factory || selected === 'below') return log.skip(path, 'array-length');
        while (control.length > base.length) {
          log.done(join(path, control.length - 1));
          control.removeAt(control.length - 1, { emitEvent });
        }
        while (control.length < base.length) {
          const i = control.length;
          if (!log.revive(base[i]!, cursor.step(i), join(path, i), (value) => control.push(factory(value), { emitEvent }))) return;
        }
      }
      control.controls.forEach((child, i) => this.writeControl(child, base[i]!, cursor.step(i), join(path, i), log));
    } else if (isGroup(control) || isArray(control) || selected === 'below') {
      log.skip(path, 'incompatible');
    } else {
      if (!this.holds(control, base, cursor, path) && !log.revive(base, cursor, path, (value) => control.setValue(value, { emitEvent }))) return;
      if (log.options.markPristine) control.markAsPristine({ emitEvent });
      if (log.options.markUntouched) control.markAsUntouched({ emitEvent });
    }
  }

  private holds(control: AbstractControl, base: Doc, cursor: Cursor, path: string): boolean {
    try {
      return same(new Reader(this.settings).copy(control.value, cursor, path), base);
    } catch {
      return false; // An unsupported value is certainly not the baseline.
    }
  }
}
