/**
 * Formats a decimal amount STRING as Indian-grouped rupees, e.g.
 * "1250.00" -> "₹1,250.00" and "12345678.90" -> "₹1,23,45,678.90".
 *
 * Money must never touch a JS `number` (HANDOFF §6.1, §9). A float cannot
 * represent paise exactly and large amounts can exceed Number.MAX_SAFE_INTEGER,
 * so this function never calls `Number()` or `parseFloat()` — grouping is done
 * directly on the string's digits.
 */
export function formatMoney(amount: string): string {
  if (typeof amount !== 'string') {
    throw new TypeError('formatMoney() expects a decimal string, never a number.');
  }
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) {
    throw new Error(`"${amount}" is not a valid decimal amount string.`);
  }
  const [, sign, integerPart, fractionPart] = match;
  const paddedFraction = `${fractionPart ?? ''}00`.slice(0, 2);
  return `${sign ?? ''}₹${groupIndian(integerPart ?? '0')}.${paddedFraction}`;
}

/** Groups digits Indian-style: last 3 together, then pairs of 2 leftward — "12345678" -> "1,23,45,678". */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) {
    groups.unshift(rest);
  }
  return `${groups.join(',')},${last3}`;
}

export interface DecimalParts {
  sign: string;
  integerPart: string;
  fractionPart: string | undefined;
}

/** Splits a decimal string into sign/integer/fraction without ever touching `Number`/`parseFloat`. Throws on anything that isn't a plain decimal string. */
export function parseDecimal(amount: string): DecimalParts {
  if (typeof amount !== 'string') {
    throw new TypeError('parseDecimal() expects a decimal string, never a number.');
  }
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) {
    throw new Error(`"${amount}" is not a valid decimal amount string.`);
  }
  const [, sign, integerPart, fractionPart] = match;
  return { sign: sign ?? '', integerPart: integerPart ?? '0', fractionPart };
}

/** Trims trailing zeros off a fraction string, never going below `minDp` digits. `''`/`undefined` in is treated as all-zero. */
export function trimFraction(fractionPart: string | undefined, minDp: number): string {
  let fraction = (fractionPart ?? '').padEnd(minDp, '0');
  while (fraction.length > minDp && fraction.endsWith('0')) {
    fraction = fraction.slice(0, -1);
  }
  return fraction;
}

/** Trims a fraction down to nothing (dropping the decimal point) when every remaining digit is zero. */
function trimFractionToNothing(fractionPart: string | undefined): string {
  const fraction = (fractionPart ?? '').replace(/0+$/, '');
  return fraction;
}

/**
 * Formats a rate/percentage-rate decimal string with Indian grouping and a ₹
 * prefix: at least 2 and at most 4 decimals, trailing zeros beyond 2 trimmed.
 * `"0.3750"` -> `"₹0.375"`, `"1250.0000"` -> `"₹1,250.00"`. String-in,
 * string-out — never `Number()`/`parseFloat()`.
 */
export function formatRate(amount: string): string {
  const parts = parseDecimal(amount);
  const fraction = trimFraction(parts.fractionPart, 2);
  return `${parts.sign}₹${groupIndian(parts.integerPart)}.${fraction}`;
}

/**
 * Formats a quantity decimal string with Indian grouping, trailing zeros
 * (and a bare-zero fraction) trimmed entirely. `"1500.0000"` -> `"1,500"`.
 * String-in, string-out.
 */
export function formatQuantity(amount: string): string {
  const parts = parseDecimal(amount);
  const fraction = trimFractionToNothing(parts.fractionPart);
  return `${parts.sign}${groupIndian(parts.integerPart)}${fraction ? `.${fraction}` : ''}`;
}

/**
 * Formats a rate decimal string as a percentage, trailing zeros trimmed.
 * `"18.0000"` -> `"18%"`, `"0.2500"` -> `"0.25%"`. String-in, string-out.
 */
export function formatPercent(amount: string): string {
  const parts = parseDecimal(amount);
  const fraction = trimFractionToNothing(parts.fractionPart);
  return `${parts.sign}${groupIndian(parts.integerPart)}${fraction ? `.${fraction}` : ''}%`;
}

/**
 * Normalises free-typed decimal input (Indian-grouped commas and stray
 * spaces allowed) into the canonical decimal string `moneyString`/
 * `rateString` expect, or `null` if the input isn't a valid decimal within
 * `maxDp` decimal places. Never calls `Number()`/`parseFloat()`/unary `+` —
 * every check is a regex or string slice.
 */
export function normalizeDecimalInput(raw: string, maxDp: number): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const stripped = raw.trim().replace(/[\s,]/g, '');
  if (stripped === '') {
    return null;
  }
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(stripped);
  if (!match) {
    return null;
  }
  const [, sign, integerPart, fractionPart] = match;
  if (fractionPart && fractionPart.length > maxDp) {
    return null;
  }
  const normalizedInteger = (integerPart ?? '0').replace(/^0+(?=\d)/, '');
  const zero = /^0*$/.test(normalizedInteger) && (!fractionPart || /^0*$/.test(fractionPart));
  const finalSign = sign && !zero ? '-' : '';
  return `${finalSign}${normalizedInteger}${fractionPart ? `.${fractionPart}` : ''}`;
}
