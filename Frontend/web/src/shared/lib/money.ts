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

interface DecimalParts {
  sign: string;
  integerPart: string;
  fractionPart: string | undefined;
}

/** Splits a decimal string into sign/integer/fraction without ever touching `Number`/`parseFloat`. Throws on anything that isn't a plain decimal string. */
function parseDecimal(amount: string): DecimalParts {
  if (typeof amount !== 'string') {
    throw new TypeError('shared/lib/money.ts expects a decimal string, never a number.');
  }
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) {
    throw new Error(`"${amount}" is not a valid decimal amount string.`);
  }
  const [, sign, integerPart, fractionPart] = match;
  return { sign: sign ?? '', integerPart: integerPart ?? '0', fractionPart };
}

/** Trims trailing zeros off a fraction string, never going below `minDp` digits. `''`/`undefined` in is treated as all-zero. */
function trimFraction(fractionPart: string | undefined, minDp: number): string {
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

function isZeroAmount({ integerPart, fractionPart }: DecimalParts): boolean {
  return /^0*$/.test(integerPart) && /^0*$/.test(fractionPart ?? '');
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
 * Formats a money amount with its Dr/Cr side, e.g. `"₹1,250.00 Dr"`. Zero
 * renders as `"₹0.00"` with no sign and no suffix — HANDOFF §9.9 (a zero
 * balance has no side). String-in, string-out.
 */
export function formatDrCr(amount: string, drCr: 'dr' | 'cr'): string {
  const parts = parseDecimal(amount);
  const formatted = formatMoney(`${parts.integerPart}.${trimFraction(parts.fractionPart, 2)}`);
  if (isZeroAmount(parts)) {
    return formatted;
  }
  return `${parts.sign}${formatted} ${drCr === 'dr' ? 'Dr' : 'Cr'}`;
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

/**
 * Adds decimal strings exactly and returns a decimal string with at least two
 * decimals: `sumMoney(['0.10', '0.20'])` is `'0.30'`. Works on scaled `BigInt`
 * integers, so it is exact for any magnitude and never touches `Number`,
 * `parseFloat` or unary `+` (HANDOFF §9.7). An empty list sums to `'0.00'`.
 */
export function sumMoney(amounts: readonly string[]): string {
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

/** `a - b` on decimal strings, exact, at least two decimals: `subMoney('100.00', '99.99')` is `'0.01'`. */
export function subMoney(a: string, b: string): string {
  return sumMoney([a, negateDecimalString(b)]);
}

/** The amount without its sign (`'-0.01'` -> `'0.01'`). Input must already be a decimal string. */
export function absMoney(amount: string): string {
  return amount.trim().startsWith('-') ? amount.trim().slice(1) : amount.trim();
}

/** -1, 0 or 1, exactly, by comparing as decimal strings (no `Number`). */
export function compareMoney(a: string, b: string): -1 | 0 | 1 {
  const diff = subMoney(a, b);
  if (!/[1-9]/.test(diff)) return 0;
  return diff.startsWith('-') ? -1 : 1;
}

/** True when the amount string has at least one non-zero digit (a string test, no number conversion). */
export function isPositiveMoney(amount: string): boolean {
  return !amount.trim().startsWith('-') && /[1-9]/.test(amount);
}

/**
 * Completes a half-typed amount the way a person reads it: `'.5'` is `'0.5'` and `'12.'` is
 * `'12'`. Anything else is returned trimmed and unchanged (string edits only, no number).
 */
export function completeTypedAmount(raw: string): string {
  return raw
    .trim()
    .replace(/^(-?)\./, (_match, sign: string) => `${sign}0.`)
    .replace(/\.$/, '');
}

/**
 * What a grid cell holds, as a canonical amount: the normalised text when it is a valid
 * non-negative money value (up to 2 decimals), otherwise `'0.00'`. Used for live totals while
 * the user is still typing: `'12.'` counts as 12 and `'.5'` as 0.50; `''`, `'.'` and `'-'` count as nothing.
 */
export function cellAmount(raw: string): string {
  const normalised = normalizeDecimalInput(completeTypedAmount(raw), 2);
  if (normalised === null || normalised.startsWith('-')) return '0.00';
  return normalised;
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
