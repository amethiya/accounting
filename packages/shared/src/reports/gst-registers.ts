import { z } from 'zod';

import { reportMeta } from './common.js';
import { isoDay } from '../module-common/index.js';

/** T-6705 - the three GST registers: tax the company pays itself (reverse charge), credit it takes, and what it paid. */
const money = z.string();
const heads = { igst: money, cgst: money, sgst: money, cess: money, tax: money };
const range = z.object({ dateFrom: isoDay, dateTo: isoDay });
const inwardType = z.enum(['purchase_bill', 'debit_note', 'expense']);
const document = {
  documentType: inwardType,
  documentId: z.string().uuid(),
  number: z.string().nullable(),
  date: z.string(),
  supplierName: z.string(),
  supplierGstin: z.string().nullable(),
  supplierBillNumber: z.string().nullable(),
};

/** A debit note lowers what came before, so its amounts are below zero. */
export const rcmRegisterQuery = range;
export type RcmRegisterQuery = z.infer<typeof rcmRegisterQuery>;
export const rcmRegisterRow = z.object({ ...document, taxable: money, ...heads, /** Credit the company may take for the tax it paid itself. */ credit: money });
export type RcmRegisterRow = z.infer<typeof rcmRegisterRow>;
export const rcmRegisterResponse = z.object({
  meta: reportMeta,
  rows: z.array(rcmRegisterRow),
  totals: z.object({ taxable: money, ...heads, credit: money }),
});
export type RcmRegisterResponse = z.infer<typeof rcmRegisterResponse>;

export const itcCreditFilter = z.enum(['taken', 'not_taken', 'reverse_charge']);
export const itcRegisterQuery = range.extend({ credit: itcCreditFilter.optional() });
export type ItcRegisterQuery = z.infer<typeof itcRegisterQuery>;
export const itcRegisterRow = z.object({
  ...document,
  taxable: money,
  ...heads,
  /** Of the tax: credit taken, credit the law blocks, and credit given back. */
  taken: money,
  blocked: money,
  reversed: money,
  /** At least one line is on reverse charge. */
  reverseCharge: z.boolean(),
});
export type ItcRegisterRow = z.infer<typeof itcRegisterRow>;
export const itcRegisterResponse = z.object({
  meta: reportMeta,
  rows: z.array(itcRegisterRow),
  totals: z.object({ taxable: money, ...heads, taken: money, blocked: money, reversed: money }),
});
export type ItcRegisterResponse = z.infer<typeof itcRegisterResponse>;

export const gstPaymentRegisterQuery = range;
export type GstPaymentRegisterQuery = z.infer<typeof gstPaymentRegisterQuery>;
export const gstPaymentRow = z.object({
  voucherId: z.string().uuid(),
  date: z.string(),
  number: z.string().nullable(),
  /** `due`: a month's tax was worked out. `paid`: money went to the government. */
  kind: z.enum(['due', 'paid']),
  /** Challan number, or the return the set-off belongs to. */
  reference: z.string().nullable(),
  narration: z.string().nullable(),
  /** Tax settled with credit in that month's set-off. */
  creditUsed: money,
  due: money,
  paid: money,
  /** Still to pay after this line. */
  balance: money,
});
export type GstPaymentRow = z.infer<typeof gstPaymentRow>;
export const gstPaymentRegisterResponse = z.object({
  meta: reportMeta,
  opening: money,
  rows: z.array(gstPaymentRow),
  totals: z.object({ creditUsed: money, due: money, paid: money }),
  closing: money,
});
export type GstPaymentRegisterResponse = z.infer<typeof gstPaymentRegisterResponse>;
