/**
 * Statement Engine value helpers (T-0411). No display text lives here: labels are in the
 * `enums` and `statement` locale files (T-0504). Every rule (which side a row is on, what
 * counts as low confidence) is decided by the server and arrives in the response.
 */

export type TxnFlag = 'low_confidence' | 'balance_mismatch' | 'duplicate';

/** Failure codes that mean "the PDF needs a (different) password" — the retry form then asks for one. */
export function isPasswordFailure(code: string | null): boolean {
  return code === 'PASSWORD_REQUIRED' || code === 'PASSWORD_INCORRECT';
}

/**
 * Formats a confidence decimal string as a percentage without any
 * floating-point parsing: `"0.9500"` -> `"95%"`, `"0.9525"` -> `"95.25%"`,
 * `"1.0000"` -> `"100%"`. Anything that isn't a plain decimal is shown as is.
 */
export function formatConfidence(confidence: string): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(confidence.trim());
  if (!match) {
    return confidence;
  }
  const integerPart = match[1] ?? '0';
  const fraction = match[2] ?? '';
  const padded = fraction.padEnd(2, '0');
  const whole = `${integerPart}${padded.slice(0, 2)}`.replace(/^0+(?=\d)/, '');
  const rest = padded.slice(2).replace(/0+$/, '');
  return `${whole}${rest ? `.${rest}` : ''}%`;
}
