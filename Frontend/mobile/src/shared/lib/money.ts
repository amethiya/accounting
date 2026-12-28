/**
 * Money and quantities as text, in Indian groups. Amounts are decimal strings from the server to the screen and never
 * become a JavaScript number, which cannot hold paise exactly.
 */

interface DecimalParts {
  sign: string;
  integerPart: string;
  fractionPart: string | undefined;
}

/** Splits a decimal string into sign/integer/fraction without ever touching `Number`/`parseFloat`. Throws on anything that isn't a plain decimal string. */
function parseDecimal(amount: string): DecimalParts {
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

/** Groups digits Indian-style: last 3 together, then pairs of 2 leftward — "12345678" -> "1,23,45,678". */
function groupIndian(digits: string): string {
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

/** Trims a fraction down to nothing (dropping the decimal point) when every remaining digit is zero. */
function trimFractionToNothing(fractionPart: string | undefined): string {
  const fraction = (fractionPart ?? '').replace(/0+$/, '');
  return fraction;
}

/**
 * Formats a decimal amount STRING as Indian-grouped rupees, e.g.
 * "1250.00" -> "₹1,250.00" and "12345678.90" -> "₹1,23,45,678.90".
 *
 * Money must never touch a JS `number`. A float cannot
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
 * Adds decimal strings exactly and returns a decimal string with at least two
 * decimals: `sumMoney(['0.10', '0.20'])` is `'0.30'`. Works on scaled `BigInt`
 * integers, so it is exact for any magnitude and never touches `Number`,
 * `parseFloat` or unary `+`. An empty list sums to `'0.00'`.
 */
function sumMoney(amounts: readonly string[]): string {
  const parsed = amounts.map(parseDecimal);
  const scale = Math.max(2, ...parsed.map((p) => (p.fractionPart ?? '').length));
  let total = 0n;
  for (const p of parsed) {
    const scaled = BigInt(`${p.integerPart}${(p.fractionPart ?? '').padEnd(scale, '0')}`);
    total += p.sign === '-' ? -scaled : scaled;
  }
  const negative = total < 0n;
  const digits = (negative ? -total : total).toString().padStart(scale + 1, '0');
  const integerPart = digits.slice(0, digits.length - scale);
  const fractionPart = digits.slice(digits.length - scale);
  return `${negative ? '-' : ''}${integerPart}.${fractionPart}`;
}

/** Flips the sign of a decimal string (`'5.00'` <-> `'-5.00'`) without any number conversion. */
function negateDecimalString(amount: string): string {
  const trimmed = amount.trim();
  return trimmed.startsWith('-') ? trimmed.slice(1) : `-${trimmed}`;
}

/** -1, 0 or 1, exactly, by comparing as decimal strings (no `Number`). */
export function compareMoney(a: string, b: string): -1 | 0 | 1 {
  const diff = sumMoney([a, negateDecimalString(b)]);
  if (!/[1-9]/.test(diff)) return 0;
  return diff.startsWith('-') ? -1 : 1;
}

const PAISE_PER_LAKH = 10_000_000n;
const PAISE_PER_CRORE = 1_000_000_000n;

const COMPACT_UNITS = {
  en: { lakh: ' L', crore: ' Cr' },
  hi: { lakh: ' लाख', crore: ' करोड़' },
} as const;

/** Rounds `paise / unit` to two decimals (half away from zero) and prints it with trailing zeros trimmed: `1240 -> '12.4'`. */
function scaledHundredths(paise: bigint, unit: bigint): bigint {
  return (paise * 100n + unit / 2n) / unit;
}

function printHundredths(hundredths: bigint): string {
  const whole = (hundredths / 100n).toString();
  const fraction = (hundredths % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

/**
 * A short rupee figure for dashboard tiles and chart axes, in Indian units: `"1240000.00"` -> `"₹12.4 L"`,
 * `"123456789.00"` -> `"₹12.35 Cr"`; below one lakh it keeps Indian grouping (`"₹45,250"`, paise only when non-zero).
 * `locale` `'hi'` prints लाख / करोड़. String-in, string-out; the arithmetic is on `BigInt` paise, never `Number`.
 * Always pair it with the full `formatMoney` figure in a tooltip or screen-reader text.
 */
export function formatMoneyCompact(amount: string, locale: string = 'en'): string {
  const { sign, integerPart, fractionPart } = parseDecimal(amount);
  const units = locale.startsWith('hi') ? COMPACT_UNITS.hi : COMPACT_UNITS.en;
  const paise = BigInt(`${integerPart}${`${fractionPart ?? ''}00`.slice(0, 2)}`);
  const prefix = paise === 0n ? '' : sign;
  if (paise >= PAISE_PER_LAKH) {
    let useCrore = paise >= PAISE_PER_CRORE;
    let hundredths = scaledHundredths(paise, useCrore ? PAISE_PER_CRORE : PAISE_PER_LAKH);
    if (!useCrore && hundredths >= 10_000n) {
      useCrore = true;
      hundredths = scaledHundredths(paise, PAISE_PER_CRORE);
    }
    const [whole = '0', fraction] = printHundredths(hundredths).split('.');
    return `${prefix}₹${groupIndian(whole)}${fraction ? `.${fraction}` : ''}${useCrore ? units.crore : units.lakh}`;
  }
  const paisePart = paise % 100n;
  const rupees = groupIndian((paise / 100n).toString());
  return `${prefix}₹${rupees}${paisePart === 0n ? '' : `.${paisePart.toString().padStart(2, '0')}`}`;
}

/** What a person types as an amount or a quantity ("1,250.50") as the server takes it, or null when it is not above zero. */
export function typedAmount(text: string, decimals = 2): string | null {
  const plain = text.replace(/[\s,₹]/g, '').replace(/^\./, '0.');
  const [whole = '', fraction = '', ...rest] = plain.split('.');
  if (rest.length > 0 || !/^\d{1,14}$/.test(whole) || !/^\d*$/.test(fraction) || fraction.length > decimals || !/[1-9]/.test(plain)) return null;
  return fraction ? `${whole}.${fraction}` : whole;
}

/** The other way round, for a field: `1250.5000` is shown as `1250.5`. */
export const typableAmount = (amount: string): string => amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
