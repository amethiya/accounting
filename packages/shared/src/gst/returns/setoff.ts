import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { unsignedMoneyString } from '../../masters/common.js';

/**
 * T-1907 D5 - the GSTR-3B Table 6.1 set-off, suggested order (section 49A / rule 88A). Pure: decimal strings in and out,
 * shared so the web can explain the same arithmetic the API shows.
 *
 *   1. Cess credit against cess liability only.
 *   2. IGST credit against IGST liability first.
 *   3. Remaining IGST credit to the head (CGST, then SGST) whose own credit is short, then to whatever CGST, then SGST,
 *      liability is left.
 *   4. CGST credit against CGST, then SGST credit against SGST.
 *   5. Leftover CGST credit, then leftover SGST credit, against IGST. Never CGST to SGST or the reverse.
 *
 * Liability here is the "other than reverse charge" liability; reverse-charge tax is paid in cash and never passed in.
 * A negative liability or credit (credit notes or debit notes larger than the period) counts as zero.
 */
export const SETOFF_HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;
export type SetoffHead = (typeof SETOFF_HEADS)[number];
export type SetoffHeads = Record<SetoffHead, string>;
export interface SetoffEntry {
  from: SetoffHead;
  to: SetoffHead;
  amount: string;
}
export interface SetoffResult {
  utilisation: SetoffEntry[];
  /** Cash still to pay per head after the credit (other than reverse charge). */
  cashPayable: SetoffHeads;
  creditCarriedForward: SetoffHeads;
}

const ZERO = new Decimal(0);
const nonNegative = (v: string): Decimal => {
  const d = new Decimal(v);
  return d.isNegative() ? ZERO : d;
};

export function computeSetOff(liabilityIn: SetoffHeads, creditIn: SetoffHeads): SetoffResult {
  const liability: Record<SetoffHead, Decimal> = {
    igst: nonNegative(liabilityIn.igst),
    cgst: nonNegative(liabilityIn.cgst),
    sgst: nonNegative(liabilityIn.sgst),
    cess: nonNegative(liabilityIn.cess),
  };
  const credit: Record<SetoffHead, Decimal> = {
    igst: nonNegative(creditIn.igst),
    cgst: nonNegative(creditIn.cgst),
    sgst: nonNegative(creditIn.sgst),
    cess: nonNegative(creditIn.cess),
  };
  const used = new Map<string, Decimal>();
  const use = (from: SetoffHead, to: SetoffHead, limit?: Decimal): void => {
    let amount = Decimal.min(credit[from], liability[to]);
    if (limit) amount = Decimal.min(amount, limit);
    if (amount.lte(0)) return;
    credit[from] = credit[from].minus(amount);
    liability[to] = liability[to].minus(amount);
    const key = `${from}>${to}`;
    used.set(key, (used.get(key) ?? ZERO).plus(amount));
  };

  use('cess', 'cess');
  use('igst', 'igst');
  // The IGST credit left over covers the head whose own credit cannot (CGST first when both are short).
  const shortCgst = Decimal.max(liability.cgst.minus(credit.cgst), ZERO);
  const shortSgst = Decimal.max(liability.sgst.minus(credit.sgst), ZERO);
  use('igst', 'cgst', shortCgst);
  use('igst', 'sgst', shortSgst);
  use('igst', 'cgst');
  use('igst', 'sgst');
  use('cgst', 'cgst');
  use('sgst', 'sgst');
  use('cgst', 'igst');
  use('sgst', 'igst');

  const order = SETOFF_HEADS;
  const utilisation: SetoffEntry[] = [];
  for (const from of ['igst', 'cgst', 'sgst', 'cess'] as const) {
    for (const to of order) {
      const amount = used.get(`${from}>${to}`);
      if (amount) utilisation.push({ from, to, amount: amount.toFixed(2) });
    }
  }
  const fmt = (r: Record<SetoffHead, Decimal>): SetoffHeads => ({ igst: r.igst.toFixed(2), cgst: r.cgst.toFixed(2), sgst: r.sgst.toFixed(2), cess: r.cess.toFixed(2) });
  return { utilisation, cashPayable: fmt(liability), creditCarriedForward: fmt(credit) };
}

/**
 * T-1909 - the draft vouchers made from the GSTR-3B working. `setoff` is a journal (output tax and RCM tax debited, the
 * credit used and the cash payable credited); `payment` is the challan paid from a bank or cash ledger. Never auto-posted
 * (Q-GST-19 A). `date` and `bankLedgerId` are required for a payment; a set-off defaults to the last day of the period.
 */
export const GST_VOUCHER_KINDS = ['setoff', 'payment'] as const;
export const gstVoucherKind = z.enum(GST_VOUCHER_KINDS);
export type GstVoucherKind = z.infer<typeof gstVoucherKind>;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DATE_INVALID');

export const createGstVoucherBody = z
  .object({
    kind: gstVoucherKind,
    date: isoDay.optional(),
    bankLedgerId: z.string().uuid().optional(),
    amount: unsignedMoneyString.optional(),
    challanNumber: z.string().trim().min(1).max(30).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== 'payment') return;
    if (!v.date) ctx.addIssue({ code: 'custom', path: ['date'], message: 'DATE_REQUIRED' });
    if (!v.bankLedgerId) ctx.addIssue({ code: 'custom', path: ['bankLedgerId'], message: 'LEDGER_REQUIRED' });
    if (v.amount !== undefined && !/[1-9]/.test(v.amount)) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'AMOUNT_MUST_BE_POSITIVE' });
  });
export type CreateGstVoucherBody = z.infer<typeof createGstVoucherBody>;

export const gstVoucherParams = z.object({ period: z.string().trim().min(1).max(10) });
export type GstVoucherParams = z.infer<typeof gstVoucherParams>;

export const gstVoucherDraftResponse = z.object({
  voucherId: z.string().uuid(),
  kind: gstVoucherKind,
  status: z.literal('draft'),
  lines: z.array(z.object({ ledgerId: z.string().uuid(), ledgerName: z.string(), debit: z.string(), credit: z.string() })),
  /** `books_check_difference` when the 3B working and the GST ledgers disagree on an output or input head. */
  warnings: z.array(z.string()),
});
export type GstVoucherDraftResponse = z.infer<typeof gstVoucherDraftResponse>;
