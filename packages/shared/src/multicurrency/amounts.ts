import { Decimal } from 'decimal.js';

/** One line of a foreign invoice or bill in its own currency: quantity times price less the discount, to two decimals. */
export const fxLineAmount = (l: { quantity: string; rate: string; discountPercent: string | null }): string =>
  new Decimal(l.quantity).times(l.rate).times(new Decimal(100).minus(l.discountPercent ?? 0)).div(100).toFixed(2, Decimal.ROUND_HALF_UP);

const typed = (v: string): string => (/^\d+(\.\d+)?$/.test(v) ? v : '0');
/** The running total of a form still being filled in, before GST. A field that is not a number yet counts as nothing. */
export function fxPreview(lines: ReadonlyArray<{ quantity: string; rate: string; discountPercent: string }>, rate: string): { foreign: string; inr: string } {
  const foreign = lines.reduce((s, l) => s.plus(fxLineAmount({ quantity: typed(l.quantity), rate: typed(l.rate), discountPercent: typed(l.discountPercent) })), new Decimal(0));
  return { foreign: foreign.toFixed(2), inr: foreign.times(typed(rate)).toFixed(2, Decimal.ROUND_HALF_UP) };
}
