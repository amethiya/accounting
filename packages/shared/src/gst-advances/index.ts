import { z } from 'zod';

import { isoDay, optionalText, positiveMoney, reasonBody, recordVersion } from '../module-common/index.js';

/**
 * T-6704 - GST on advances: money a customer pays before the invoice. For services the tax is due in the month the money
 * came in (GSTR-1 table 11A) and is taken back when the invoice is raised (table 11B). Money is a 2-dp string.
 */
const money = z.string();
const heads = { taxable: money, igst: money, cgst: money, sgst: money, cess: money };

/** A receipt no invoice accounts for yet, so it may be an advance. */
export const gstAdvanceReceipt = z.object({
  voucherId: z.string().uuid(),
  number: z.string().nullable(),
  date: z.string(),
  partyId: z.string().uuid(),
  partyName: z.string(),
  amount: money,
  /** Not matched to an invoice and not already recorded as an advance. */
  available: money,
  /** The customer's state, as the first suggestion for the place of supply. */
  stateCode: z.string().nullable(),
});
export type GstAdvanceReceipt = z.infer<typeof gstAdvanceReceipt>;
export const gstAdvanceReceiptList = z.object({ items: z.array(gstAdvanceReceipt) });
export type GstAdvanceReceiptList = z.infer<typeof gstAdvanceReceiptList>;

export const gstAdvanceBody = z
  .object({
    voucherId: z.string({ invalid_type_error: 'REQUIRED' }).uuid('REQUIRED'),
    placeOfSupply: z.string({ invalid_type_error: 'REQUIRED' }).regex(/^\d{2}$/, 'REQUIRED'),
    taxRateId: z.string({ invalid_type_error: 'REQUIRED' }).uuid('REQUIRED'),
    /** The part of the receipt that is an advance for services, tax included. */
    gross: positiveMoney,
    note: optionalText(200),
  })
  .strict();
export type GstAdvanceBody = z.infer<typeof gstAdvanceBody>;

export const gstAdvanceUseBody = z.object({ invoiceId: z.string({ invalid_type_error: 'REQUIRED' }).uuid('REQUIRED'), gross: positiveMoney, version: recordVersion }).strict();
export type GstAdvanceUseBody = z.infer<typeof gstAdvanceUseBody>;
export const gstAdvanceUndoUseBody = reasonBody.extend({ useId: z.string().uuid() }).strict();
export type GstAdvanceUndoUseBody = z.infer<typeof gstAdvanceUndoUseBody>;

export const GST_ADVANCE_STATUSES = ['open', 'used', 'cancelled'] as const;
export const gstAdvanceStatus = z.enum(GST_ADVANCE_STATUSES);
export type GstAdvanceStatus = z.infer<typeof gstAdvanceStatus>;

export const gstAdvanceUse = z.object({
  id: z.string().uuid(),
  invoiceId: z.string().uuid(),
  invoiceNumber: z.string().nullable(),
  date: isoDay,
  gross: money,
  ...heads,
  voucherId: z.string().uuid().nullable(),
});
export type GstAdvanceUse = z.infer<typeof gstAdvanceUse>;

export const gstAdvance = z.object({
  id: z.string().uuid(),
  status: gstAdvanceStatus,
  receiptVoucherId: z.string().uuid(),
  receiptNumber: z.string().nullable(),
  /** The day the money came in: its month is the month the tax is due. */
  date: z.string(),
  partyId: z.string().uuid(),
  partyName: z.string(),
  placeOfSupply: z.string(),
  supplyType: z.enum(['INTRA', 'INTER']),
  taxRate: z.string(),
  gross: money,
  ...heads,
  /** Tax-inclusive amount not yet taken by an invoice. */
  left: money,
  /** The receipt is already matched to an invoice, but the advance is not: the invoice's tax would be paid twice. */
  toUse: z.boolean(),
  voucherId: z.string().uuid().nullable(),
  note: z.string().nullable(),
  uses: z.array(gstAdvanceUse),
  version: recordVersion,
});
export type GstAdvance = z.infer<typeof gstAdvance>;
export const gstAdvanceQuery = z.object({ status: gstAdvanceStatus.optional() });
export type GstAdvanceQuery = z.infer<typeof gstAdvanceQuery>;
export const gstAdvanceList = z.object({ items: z.array(gstAdvance) });
export type GstAdvanceList = z.infer<typeof gstAdvanceList>;

/** Posted invoices of the same customer, dated on or after the advance. */
export const gstAdvanceInvoice = z.object({ id: z.string().uuid(), number: z.string().nullable(), date: z.string(), total: money, /** Total less advances already used on it. */ room: money });
export type GstAdvanceInvoice = z.infer<typeof gstAdvanceInvoice>;
export const gstAdvanceInvoiceList = z.object({ items: z.array(gstAdvanceInvoice) });
export type GstAdvanceInvoiceList = z.infer<typeof gstAdvanceInvoiceList>;
