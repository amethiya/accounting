/**
 * Quantities are NUMERIC(18,4) decimal STRINGS from the server (HANDOFF section 9.7 on the
 * client). `formatQuantity` groups the digits Indian-style and trims trailing zeros of the
 * fraction (up to four decimals); it works on the string and never calls `Number()` or
 * `parseFloat()`. The implementation is shared with `money.ts`, which already splits a decimal
 * string for the masters screens; this module is the name inventory code imports.
 */
export { formatQuantity } from './money.js';

/** True when the decimal string is below zero (a negative sign and at least one non-zero digit). */
export function isNegativeQuantity(value: string): boolean {
  return /^\s*-/.test(value) && /[1-9]/.test(value);
}

/** True when every digit of the decimal string is zero. */
export function isZeroQuantity(value: string): boolean {
  return !/[1-9]/.test(value);
}
