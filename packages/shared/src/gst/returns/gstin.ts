/** T-1902 D8: the GSTN check-digit (mod-36) test. Masters keep format-only validation; returns want the checksum too. */
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_SHAPE = /^(0[1-9]|[1-2]\d|3[0-8])[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The expected 15th character for the first 14 characters of a GSTIN, or null when they are not valid GSTIN characters. */
export function gstinCheckChar(first14: string): string | null {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = CHARS.indexOf(first14.charAt(i));
    if (value < 0) return null;
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS.charAt((36 - (sum % 36)) % 36);
}

/** True when `gstin` has the GSTIN shape and its last character is the right check digit. */
export function gstinChecksumValid(gstin: string): boolean {
  const g = gstin.trim().toUpperCase();
  if (!GSTIN_SHAPE.test(g)) return false;
  return gstinCheckChar(g.slice(0, 14)) === g.charAt(14);
}
