/** Shared by configuration validation and export markers; names are single-line, at most 64 code points. */
export function isValidProductName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !/[\ud800-\udfff]/u.test(value) && [...value].length <= 64 &&
    !/[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufffe\uffff]/u.test(value);
}
