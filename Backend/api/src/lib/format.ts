import { Decimal } from 'decimal.js';

/**
 * T-1307 D10: server-side number and date formatting for documents (Q-LANG-04 A): Indian lakh/crore grouping,
 * Latin digits, dates as DD-MM-YYYY. Equivalent to the web's `formatMoney` family; strings in, strings out.
 */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) groups.unshift(rest);
  return `${groups.join(',')},${last3}`;
}

function grouped(value: Decimal, minDp: number, maxDp: number): string {
  const fixed = value.abs().toDecimalPlaces(maxDp, Decimal.ROUND_HALF_UP).toFixed(maxDp);
  const [intPart = '0', fracRaw = ''] = fixed.split('.');
  let frac = fracRaw;
  while (frac.length > minDp && frac.endsWith('0')) frac = frac.slice(0, -1);
  const sign = value.isNegative() && !value.isZero() ? '-' : '';
  return `${sign}${groupIndian(intPart)}${frac ? `.${frac}` : ''}`;
}

/** "1234567.5" -> "12,34,567.50" (no symbol: the column header carries the currency). */
export function formatAmount(amount: string): string {
  return grouped(new Decimal(amount), 2, 2);
}

/** "1234567.5" -> "₹12,34,567.50". */
export function formatRupees(amount: string): string {
  const text = formatAmount(amount);
  return text.startsWith('-') ? `-₹${text.slice(1)}` : `₹${text}`;
}

/** A rate or price: at least 2, at most 4 decimals. */
export function formatRate(amount: string): string {
  return grouped(new Decimal(amount), 2, 4);
}

/** A quantity: up to 4 decimals, trailing zeros trimmed. */
export function formatQuantity(amount: string): string {
  return grouped(new Decimal(amount), 0, 4);
}

/** "18.0000" -> "18%". */
export function formatPercent(amount: string): string {
  return `${grouped(new Decimal(amount), 0, 4)}%`;
}

/** "2026-04-05" -> "05-04-2026". Anything else is returned unchanged. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : iso;
}
