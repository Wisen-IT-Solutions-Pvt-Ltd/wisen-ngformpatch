/** A value that JSON can represent without loss. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

type IsAny<T> = 0 extends 1 & T ? true : false;
type Primitive = string | number | boolean | null | undefined;

/** The JSON document of a form value. Types JSON does not know (Date and others) become `JsonValue`. */
export type FormDocument<T> =
  IsAny<T> extends true
    ? T
    : T extends Primitive
      ? T
      : T extends readonly (infer U)[]
        ? FormDocument<U>[]
        : T extends Date | bigint | symbol | ((...args: never[]) => unknown)
          ? JsonValue
          : T extends object
            ? { [K in keyof T]: FormDocument<T[K]> }
            : JsonValue;

/** A partial update: every object member is optional, arrays are complete. */
export type PatchPayload<T> =
  IsAny<T> extends true
    ? T
    : T extends Primitive
      ? T
      : T extends readonly unknown[]
        ? FormDocument<T>
        : T extends Date | bigint | symbol | ((...args: never[]) => unknown)
          ? JsonValue
          : T extends object
            ? { [K in keyof T]?: PatchPayload<T[K]> }
            : JsonValue;

/** One RFC 6902 operation. `copy` is never generated. */
export type JsonPatchOperation =
  | { readonly op: 'add' | 'replace' | 'test'; readonly path: string; readonly value: JsonValue }
  | { readonly op: 'remove'; readonly path: string }
  | { readonly op: 'move'; readonly from: string; readonly path: string };

/** An RFC 7396 document. A `null` object member means "delete". */
export type JsonMergePatch = JsonValue;

export type FormChange =
  | { readonly kind: 'added'; readonly path: string; readonly currentValue: JsonValue }
  /** `path` points into the baseline. */
  | { readonly kind: 'removed'; readonly path: string; readonly previousValue: JsonValue }
  | { readonly kind: 'modified'; readonly path: string; readonly previousValue: JsonValue; readonly currentValue: JsonValue }
  /** Only for keyed arrays. `from` points into the baseline, `path` into the current value. */
  | { readonly kind: 'moved'; readonly path: string; readonly from: string };

export interface ArrayChanges {
  readonly added: readonly JsonValue[];
  readonly removed: readonly JsonValue[];
  readonly updated: readonly { readonly key: string | number; readonly changes: JsonValue }[];
  readonly reordered: boolean;
}

export type ArrayDiffStrategy = 'replace' | 'index' | 'keyed';

export interface ArrayDiffOptions {
  readonly strategy: ArrayDiffStrategy;
  /** Property that identifies an item. Required for `keyed`, not allowed otherwise. */
  readonly key?: string;
  /** Treat current items without a key as new items (ids created by the server). Default: false, which reports NFP006. */
  readonly allowNewWithoutKey?: boolean;
  /** What to do when keys are missing or duplicated. `replace` sends the whole array. Default: `error`. */
  readonly onKeyConflict?: 'error' | 'replace';
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the value type depends on the path, which TypeScript cannot follow */
export interface FieldPatchOptions {
  /** Converts the control value to the API value. Applied to the baseline and the current value. Must be pure. */
  readonly normalize?: (value: any) => unknown;
  /** Returns true when a difference should be ignored. Receives normalized values. */
  readonly equal?: (previous: any, current: any) => boolean;
  /** Converts the API value back to a control value, for `restoreValues()`. */
  readonly restore?: (value: any) => unknown;
  /** Always send this object as a whole in partial JSON and JSON Patch. */
  readonly atomic?: boolean;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Options of the pure diff functions. Paths are JSON Pointers in which `*` matches any one segment. */
export interface DiffOptions {
  /** Only these paths (and everything below them) may be sent. */
  readonly include?: readonly string[];
  /** These paths are never sent. Wins over `include`. */
  readonly exclude?: readonly string[];
  /** These paths are not even copied into a snapshot. Implies `exclude`. */
  readonly omitFromSnapshot?: readonly string[];
  readonly fields?: Readonly<Record<string, FieldPatchOptions>>;
  readonly arrays?: Readonly<Record<string, ArrayDiffOptions>>;
  /** Strategy of arrays not listed in `arrays`. Default: `replace`. */
  readonly arrayStrategy?: 'replace' | 'index';
  /** How partial JSON represents a removed property. Default: `error` (NFP008). */
  readonly partialDeletion?: 'error' | 'null';
  /** Default: `reject` (NFP001). `omit` leaves the property out; undefined array items are always rejected. */
  readonly undefinedPolicy?: 'reject' | 'omit';
  /** Default: 32. */
  readonly maxDepth?: number;
  /** Values visited per document. Default: 100 000. */
  readonly maxNodes?: number;
  /** Operations per JSON Patch. Default: 10 000. */
  readonly maxOperations?: number;
}

