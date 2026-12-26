/** Stable error identifiers. See docs/error-codes.md. */
export type FormPatchErrorCode = `NFP0${'01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21'}`;

/** Messages name the path, never the value. */
export class FormPatchError extends Error {
  override readonly name: string = 'FormPatchError';

  constructor(
    readonly code: FormPatchErrorCode,
    message: string,
    readonly path?: string,
    options?: ErrorOptions,
  ) {
    super(`${code}: ${message}${path === undefined ? '' : ` (path: "${path}")`}`, options);
  }
}
