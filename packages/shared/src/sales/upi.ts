import { Decimal } from 'decimal.js';
import { z } from 'zod';

/**
 * Scan to pay (M22): a UPI payment link (`upi://pay?...`, NPCI UPI Linking Specification 1.6) built from the company's own
 * UPI ID. No payment provider is involved: the customer's UPI app fills in the amount, the customer confirms it, and the
 * money goes straight to the company's bank. Nothing tells the app that it was paid; the receipt is still recorded by hand.
 */

/** `name@handle`: letters, digits, dot, hyphen and underscore before the `@`; a letter-first handle with no dot after it (so an email address is refused). */
export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,99}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const UPI_ID_MAX = 164;

export interface UpiPaymentInput {
  upiId: string;
  payeeName: string;
  /** A positive decimal string; written with exactly two decimals. */
  amount: string;
  /** Goes in the note, so the company can match the money in its bank statement. */
  invoiceNumber: string;
}

const PAYEE_NAME_MAX = 50;
const NOTE_MAX = 50;

/** The payment link, or null when there is nothing to pay or the UPI ID is not usable. */
export function buildUpiUri(input: UpiPaymentInput): string | null {
  if (!UPI_ID_PATTERN.test(input.upiId)) return null;
  const amount = new Decimal(input.amount);
  if (!amount.isFinite() || amount.lte(0)) return null;
  const clip = (value: string, max: number): string => [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('');
  const pairs: [string, string][] = [
    ['pn', clip(input.payeeName, PAYEE_NAME_MAX)],
    ['tn', clip(`Invoice ${input.invoiceNumber}`, NOTE_MAX)],
    ['am', amount.toFixed(2)],
    ['cu', 'INR'],
  ];
  // The `@` of the UPI ID stays literal, as in the specification's examples; the pattern above leaves nothing to escape.
  return `upi://pay?pa=${input.upiId}&${pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** `GET /sales/invoices/:id/payment-code`: the code for the phone's screen. */
export const invoicePaymentCode = z.object({
  /** What is still due; `0.00` when paid, cancelled or not numbered yet. */
  amountDue: z.string(),
  /** False until the company sets its UPI ID. */
  hasUpiId: z.boolean(),
  /** Null when there is nothing to pay or no UPI ID. */
  code: z.object({ upiId: z.string(), /** A `data:` URI of a PNG image, which a phone can draw. */ image: z.string() }).nullable(),
});
export type InvoicePaymentCode = z.infer<typeof invoicePaymentCode>;
