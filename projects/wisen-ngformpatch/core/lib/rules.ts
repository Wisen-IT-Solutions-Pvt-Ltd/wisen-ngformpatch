import { FormPatchError } from './error';
import type { ArrayDiffOptions, DiffOptions, FieldPatchOptions } from './models';

const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

export function assertSafeKey(key: string, path: string): void {
  if (UNSAFE.has(key)) throw new FormPatchError('NFP015', 'Property names __proto__, constructor and prototype are not allowed', path);
}

/** Appends one segment to a JSON Pointer (RFC 6901). */
export function join(path: string, key: string | number): string {
  return `${path}/${typeof key === 'string' ? key.replace(/~/g, '~0').replace(/\//g, '~1') : key}`;
}

export function parsePointer(pointer: string): string[] {
  if (typeof pointer !== 'string' || (pointer !== '' && !pointer.startsWith('/')) || /~(?![01])/.test(pointer)) {
    throw new FormPatchError('NFP004', 'Not a JSON Pointer such as "/address/city" (in names, write "~" as "~0" and "/" as "~1")', String(pointer));
  }
  const keys = pointer.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  for (const key of keys) assertSafeKey(key, pointer);
  return keys;
}

/** One node of the trie that all configured paths are compiled into. */
interface Rule {
  readonly next: Map<string, Rule>;
  /** An `include` path ends in this node or below it. */
  leadsToInclude?: boolean;
  include?: boolean;
  exclude?: boolean;
  omit?: boolean;
  field?: FieldPatchOptions;
  array?: ArrayDiffOptions;
}

/** The rules that apply at one position of a document. */
export class Cursor {
  readonly hidden: boolean;
  readonly omit: boolean;
  readonly field: FieldPatchOptions | undefined;
  readonly array: ArrayDiffOptions | undefined;

  constructor(
    private readonly rules: readonly Rule[],
    private readonly included: boolean,
  ) {
    this.omit = rules.some((r) => r.omit);
    this.hidden = this.omit || rules.some((r) => r.exclude) || (!included && !rules.some((r) => r.leadsToInclude));
    this.field = rules.find((r) => r.field)?.field;
    this.array = rules.find((r) => r.array)?.array;
  }

  step(key: string | number): Cursor {
    if (this === FREE) return FREE;
    const next: Rule[] = [];
    for (const rule of this.rules) {
      // An exact match is more specific than a wildcard, so it goes first.
      const exact = rule.next.get(String(key));
      const any = rule.next.get('*');
      if (exact) next.push(exact);
      if (any && any !== exact) next.push(any);
    }
    const included = this.included || next.some((r) => r.include);
    return included && !next.length ? FREE : new Cursor(next, included);
  }
}

/** Nothing is configured here or below. */
export const FREE: Cursor = new Cursor([], true);

export type Settings = Required<Pick<DiffOptions, 'arrayStrategy' | 'partialDeletion' | 'undefinedPolicy' | 'maxDepth' | 'maxNodes' | 'maxOperations'>> & {
  readonly root: Cursor;
};

const invalid = (message: string, path?: string): never => {
  throw new FormPatchError('NFP011', message, path);
};

const CHOICES: Record<string, readonly unknown[]> = {
  arrayStrategy: ['replace', 'index'],
  partialDeletion: ['error', 'null'],
  undefinedPolicy: ['reject', 'omit'],
};
const KNOWN = ['include', 'exclude', 'omitFromSnapshot', 'fields', 'arrays', 'maxDepth', 'maxNodes', 'maxOperations'];

/** Checks that `config` has only known option names and, for `choices`, only known values. */
export function checkOptions(config: object, known: readonly string[], choices: Record<string, readonly unknown[]>): void {
  for (const [name, value] of Object.entries(config)) {
    const allowed = choices[name];
    if (allowed ? value !== undefined && !allowed.includes(value) : !known.includes(name)) {
      invalid(allowed ? `${name} must be one of: ${allowed.join(', ')}` : `Unknown option "${name}"`);
    }
  }
}

export function compile(options: DiffOptions, extraNames: readonly string[] = []): Settings {
  checkOptions(options, [...KNOWN, ...extraNames], CHOICES);
  const root: Rule = { next: new Map() };
  const at = (pointer: string, visit?: (r: Rule) => void): Rule => {
    let rule = root;
    visit?.(rule);
    for (const key of parsePointer(pointer)) {
      let next = rule.next.get(key);
      if (!next) rule.next.set(key, (next = { next: new Map() }));
      rule = next;
      visit?.(rule);
    }
    return rule;
  };
  const list = (name: 'include' | 'exclude' | 'omitFromSnapshot'): readonly string[] => {
    const paths = options[name] ?? [];
    if (!Array.isArray(paths)) invalid(`${name} must be an array of paths`);
    return paths;
  };
  if (options.include?.length === 0) invalid('include must not be empty');
  for (const p of list('include')) at(p, (r) => (r.leadsToInclude = true)).include = true;
  for (const p of list('exclude')) at(p).exclude = true;
  for (const p of list('omitFromSnapshot')) at(p).omit = true;
  for (const [p, field] of Object.entries(options.fields ?? {})) {
    checkOptions(field, ['normalize', 'equal', 'restore'], { atomic: [true, false] });
    for (const name of ['normalize', 'equal', 'restore'] as const) {
      if (field[name] !== undefined && typeof field[name] !== 'function') invalid(`${name} must be a function`, p);
    }
    at(p).field = { ...field };
  }
  for (const [p, array] of Object.entries(options.arrays ?? {})) {
    checkOptions(array, ['key'], { strategy: ['replace', 'index', 'keyed'], allowNewWithoutKey: [true, false], onKeyConflict: ['error', 'replace'] });
    const keyed = array.strategy === 'keyed';
    if (!array.strategy) invalid('An array needs a strategy: replace, index or keyed', p);
    if (keyed ? typeof array.key !== 'string' || !array.key : (array.key ?? array.allowNewWithoutKey ?? array.onKeyConflict) !== undefined) {
      invalid(keyed ? 'The keyed strategy needs a key, for example key: "id"' : 'key, allowNewWithoutKey and onKeyConflict need strategy "keyed"', p);
    }
    at(p).array = { ...array };
  }
  const check = (rule: Rule): void => {
    for (const [key, next] of rule.next) {
      // Items move in a keyed array, so a rule for one position would hit a different item each time.
      if (rule.array?.strategy === 'keyed' && key !== '*') invalid('Use "*" instead of an index below a keyed array');
      check(next);
    }
  };
  check(root);

  const { arrayStrategy = 'replace', partialDeletion = 'error', undefinedPolicy = 'reject', maxDepth = 32, maxNodes = 100_000, maxOperations = 10_000 } = options;
  const limits = { maxDepth, maxNodes, maxOperations };
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isInteger(value) || value < 1) invalid(`${name} must be a positive whole number`);
  }
  return { arrayStrategy, partialDeletion, undefinedPolicy, ...limits, root: new Cursor([root], !options.include || !!root.include) };
}
