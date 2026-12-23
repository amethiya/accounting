import type { FxKind } from '@books/shared';
import { Decimal } from 'decimal.js';

/** Foreign currency arithmetic. Pure: decimal.js in, strings out, money to two decimals, half up. */
const two = (v: Decimal.Value): string => new Decimal(v).toFixed(2, Decimal.ROUND_HALF_UP);

/** A price in rupees, to the four decimals an invoice line keeps. */
export const inrPrice = (foreignPrice: Decimal.Value, rate: Decimal.Value): string => new Decimal(foreignPrice).times(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);

/** GST is worked out in rupees by the invoice; the customer is billed its value in their currency. */
export const foreignTax = (taxInr: Decimal.Value, rate: Decimal.Value): string => two(new Decimal(taxInr).div(rate));

/**
 * What is still owed in the other currency. The books hold the balance in rupees at the document's own rate, so the
 * open share of the one is the open share of the other; a credit note or a rupee receipt made elsewhere counts too.
 */
export function foreignOpen(d: { foreignTotal: string; inrTotal: string; inrOpen: string }): string {
  const open = Decimal.max(0, d.inrOpen);
  if (open.isZero() || new Decimal(d.inrTotal).isZero()) return '0.00';
  return two(Decimal.min(d.foreignTotal, new Decimal(d.foreignTotal).times(open).div(d.inrTotal)));
}

export interface SettlementAmounts {
  /** The payment at the day's rate. */
  inr: string;
  /** The part of the document it clears, at the document's own rate. */
  booked: string;
  /** Above zero is a gain. */
  gain: string;
}
/** A payment that clears the rest of the document clears all of its rupee balance, so no paisa is left behind. */
export function settle(d: { kind: FxKind; foreignTotal: string; inrTotal: string; inrOpen: string }, amount: string, rate: string): SettlementAmounts {
  const inr = two(new Decimal(amount).times(rate));
  const all = new Decimal(amount).eq(foreignOpen(d));
  const booked = all ? two(d.inrOpen) : two(Decimal.min(d.inrOpen, new Decimal(amount).times(d.inrTotal).div(d.foreignTotal)));
  const more = new Decimal(inr).minus(booked);
  return { inr, booked, gain: two(d.kind === 'invoice' ? more : more.negated()) };
}

/** An unpaid document at another day's rate: money to come in is worth more when the rate rises, money to go out costs more. */
export function revalue(d: { kind: FxKind; foreignOpen: string; inrOpen: string }, rate: string): { inr: string; gain: string } {
  const inr = two(new Decimal(d.foreignOpen).times(rate));
  const more = new Decimal(inr).minus(d.inrOpen);
  return { inr, gain: two(d.kind === 'invoice' ? more : more.negated()) };
}
