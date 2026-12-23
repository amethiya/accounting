import { z } from 'zod';

import { isoDay, moneyOrZero, optionalDay, optionalPercent, optionalText, positiveMoney, positiveQuantity, recordListQuery, recordName, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

export * from './amounts.js';

const requiredId = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED);

/**
 * Foreign currency. The books are always in rupees: a foreign invoice or bill is an ordinary sales invoice or purchase
 * bill, valued at the rate of its date, and this feature remembers what it was worth in the other currency.
 */
export const FX_CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'AUD', 'BDT', 'CAD', 'CHF', 'CNY', 'DKK', 'HKD', 'JPY', 'KES', 'KRW', 'KWD', 'LKR', 'MYR', 'NOK', 'NPR', 'NZD', 'OMR', 'QAR', 'SAR', 'SEK', 'SGD', 'THB', 'ZAR'] as const;
export const fxCurrency = z.enum(FX_CURRENCIES, { errorMap: () => ({ message: VALIDATION_CODES.REQUIRED }) });
export type FxCurrency = z.infer<typeof fxCurrency>;

/** Rupees for one unit of the other currency, up to six decimals. */
export const fxRateString = z
  .string({ invalid_type_error: VALIDATION_CODES.REQUIRED })
  .trim()
  .min(1, VALIDATION_CODES.REQUIRED)
  .regex(/^\d{1,8}(\.\d{1,6})?$/, VALIDATION_CODES.RATE_FORMAT_INVALID)
  .refine((v) => Number(v) > 0, VALIDATION_CODES.TOO_SMALL);

// ------------------------------------------------------------------ rates and letters of undertaking

export const fxRateBody = z.object({ currency: fxCurrency, onDate: isoDay, rate: fxRateString }).strict();
export type FxRateBody = z.infer<typeof fxRateBody>;
export const fxRateView = z.object({ id: z.string().uuid(), currency: fxCurrency, onDate: z.string(), rate: z.string(), used: z.boolean() });
export type FxRateView = z.infer<typeof fxRateView>;
export const fxRateListQuery = recordListQuery.extend({ currency: z.enum(['all', ...FX_CURRENCIES]).default('all') });
export type FxRateListQuery = z.infer<typeof fxRateListQuery>;
export const fxRateOnQuery = z.object({ currency: fxCurrency, onDate: isoDay });
export type FxRateOnQuery = z.infer<typeof fxRateOnQuery>;
/** The latest saved rate on or before the day; null when there is none. */
export const fxRateOn = z.object({ rate: z.string().nullable(), onDate: z.string().nullable() });
export type FxRateOn = z.infer<typeof fxRateOn>;

/** A letter of undertaking lets the company export without charging GST, for one financial year. */
export const lutBody = z
  .object({ number: recordName(40), validFrom: isoDay, validTo: isoDay })
  .strict()
  .refine((v) => v.validFrom <= v.validTo, { path: ['validTo'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type LutBody = z.infer<typeof lutBody>;
export const lutView = z.object({ id: z.string().uuid(), number: z.string(), validFrom: z.string(), validTo: z.string(), used: z.boolean() });
export type LutView = z.infer<typeof lutView>;
export const lutList = z.object({ data: z.array(lutView) });
export type LutList = z.infer<typeof lutList>;

// ------------------------------------------------------------------ invoices and bills

export const FX_KINDS = ['invoice', 'bill'] as const;
export const fxKind = z.enum(FX_KINDS);
export type FxKind = z.infer<typeof fxKind>;
/**
 * How GST applies. Invoice: `lut` (no GST) or `igst` (charged, and claimed back as a refund). Bill: `reverse_charge`
 * (services from abroad) or `none` (goods, whose GST is paid at customs).
 */
export const FX_TREATMENTS = ['lut', 'igst', 'reverse_charge', 'none'] as const;
export const fxTreatment = z.enum(FX_TREATMENTS);
export type FxTreatment = z.infer<typeof fxTreatment>;
export const FX_TREATMENTS_OF: Record<FxKind, readonly FxTreatment[]> = { invoice: ['lut', 'igst'], bill: ['reverse_charge', 'none'] };

const shipping = {
  country: optionalText(60),
  portCode: optionalText(6),
  shippingBillNumber: optionalText(20),
  shippingBillDate: optionalDay,
};
export const fxDocumentBody = z
  .object({
    kind: fxKind,
    partyId: requiredId,
    date: isoDay,
    dueDate: optionalDay,
    currency: fxCurrency,
    rate: fxRateString,
    treatment: fxTreatment,
    /** The supplier's own bill number; bills only. */
    supplierBillNumber: optionalText(40),
    ...shipping,
    lines: z
      .array(z.object({ itemId: requiredId, description: optionalText(300), quantity: positiveQuantity, rate: positiveQuantity, discountPercent: optionalPercent }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(100, VALIDATION_CODES.TOO_MANY),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!FX_TREATMENTS_OF[v.kind].includes(v.treatment)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['treatment'], message: VALIDATION_CODES.NOT_ALLOWED });
    if (v.kind === 'bill' && !v.supplierBillNumber) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['supplierBillNumber'], message: VALIDATION_CODES.REQUIRED });
  });
export type FxDocumentBody = z.infer<typeof fxDocumentBody>;
/** Shipping papers arrive after the goods leave, so they stay editable. */
export const fxShippingBody = z.object({ ...shipping, version: z.number().int().min(1) }).strict();
export type FxShippingBody = z.infer<typeof fxShippingBody>;

export const fxState = z.enum(['open', 'part', 'paid', 'undone']);
export type FxState = z.infer<typeof fxState>;
export const fxDocumentView = z.object({
  id: z.string().uuid(),
  kind: fxKind,
  /** The sales invoice or purchase bill behind it. */
  documentId: z.string().uuid(),
  number: z.string(),
  date: z.string(),
  dueDate: z.string().nullable(),
  party: refView,
  currency: fxCurrency,
  rate: z.string(),
  foreignTotal: z.string(),
  inrTotal: z.string(),
  foreignOpen: z.string(),
  /** The unpaid part at the rate of the document's own date, as the books hold it. */
  inrOpen: z.string(),
  state: fxState,
});
export type FxDocumentView = z.infer<typeof fxDocumentView>;
export const fxDocumentListQuery = recordListQuery.extend({ kind: z.enum(['all', ...FX_KINDS]).default('all') });
export type FxDocumentListQuery = z.infer<typeof fxDocumentListQuery>;

export const fxSettlementView = z.object({
  id: z.string().uuid(),
  date: z.string(),
  foreignAmount: z.string(),
  rate: z.string(),
  /** The payment in rupees, before the bank's charges. */
  inrAmount: z.string(),
  bankCharges: z.string(),
  /** Above zero is a gain, below zero a loss. */
  gain: z.string(),
  account: z.string(),
  reference: z.string().nullable(),
  voucherId: z.string().uuid(),
  undone: z.boolean(),
});
export type FxSettlementView = z.infer<typeof fxSettlementView>;
export const fxDocumentDetail = fxDocumentView.extend({
  version: z.number(),
  treatment: fxTreatment,
  lutNumber: z.string().nullable(),
  supplierBillNumber: z.string().nullable(),
  country: z.string().nullable(),
  portCode: z.string().nullable(),
  shippingBillNumber: z.string().nullable(),
  shippingBillDate: z.string().nullable(),
  /** GST the document charges the other side, in its currency. Zero except on an invoice with IGST. */
  foreignTax: z.string(),
  partyAddress: z.string().nullable(),
  company: z.object({ name: z.string(), gstin: z.string().nullable() }),
  lines: z.array(z.object({ id: z.string().uuid(), item: z.string(), hsnCode: z.string().nullable(), description: z.string().nullable(), quantity: z.string(), unit: z.string(), rate: z.string(), discountPercent: z.string().nullable(), amount: z.string() })),
  settlements: z.array(fxSettlementView),
});
export type FxDocumentDetail = z.infer<typeof fxDocumentDetail>;

export const fxSettlementBody = z
  .object({ date: isoDay, foreignAmount: positiveMoney, rate: fxRateString, ledgerId: requiredId, bankCharges: moneyOrZero, reference: optionalText(60) })
  .strict();
export type FxSettlementBody = z.infer<typeof fxSettlementBody>;
export const fxReasonBody = z.object({ reason: recordName(500) }).strict();
export type FxReasonBody = z.infer<typeof fxReasonBody>;
export const fxSettlementParams = z.object({ id: z.string().uuid(), settlementId: z.string().uuid() });

// ------------------------------------------------------------------ value at a date, and reports

export const fxAsOfQuery = z.object({ asOf: isoDay.optional() });
export type FxAsOfQuery = z.infer<typeof fxAsOfQuery>;
export const fxValuedRow = z.object({
  id: z.string().uuid(),
  kind: fxKind,
  number: z.string(),
  date: z.string(),
  dueDate: z.string().nullable(),
  party: refView,
  currency: fxCurrency,
  bookedRate: z.string(),
  foreignOpen: z.string(),
  inrOpen: z.string(),
  /** Null when no rate is saved on or before the day. */
  rate: z.string().nullable(),
  inrNow: z.string().nullable(),
  /** Above zero is a gain if it were paid at that rate. */
  gain: z.string().nullable(),
});
export type FxValuedRow = z.infer<typeof fxValuedRow>;
export const fxOutstanding = z.object({
  asOf: z.string(),
  rows: z.array(fxValuedRow),
  totals: z.array(z.object({ kind: fxKind, currency: fxCurrency, foreignOpen: z.string(), inrOpen: z.string(), inrNow: z.string().nullable() })),
  /** Currencies in use with no rate for the day. */
  missingRates: z.array(fxCurrency),
});
export type FxOutstanding = z.infer<typeof fxOutstanding>;

export const fxRevaluationBody = z.object({ asOf: isoDay }).strict();
export type FxRevaluationBody = z.infer<typeof fxRevaluationBody>;
export const fxRevaluationView = z.object({
  id: z.string().uuid(),
  asOf: z.string(),
  gain: z.string(),
  documents: z.number(),
  by: z.string(),
  voucherId: z.string().uuid(),
  /** The same entry the other way round, dated the next day. */
  reversalVoucherId: z.string().uuid(),
  undone: z.boolean(),
  /** Only the latest one can be undone. */
  canUndo: z.boolean(),
});
export type FxRevaluationView = z.infer<typeof fxRevaluationView>;
export const fxRevaluationList = z.object({ data: z.array(fxRevaluationView) });
export type FxRevaluationList = z.infer<typeof fxRevaluationList>;

export const fxPeriodQuery = z.object({ from: isoDay, to: isoDay }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type FxPeriodQuery = z.infer<typeof fxPeriodQuery>;
export const fxGains = z.object({
  byCurrency: z.array(z.object({ currency: fxCurrency, received: z.string(), paid: z.string(), gain: z.string(), loss: z.string(), net: z.string() })),
  rows: z.array(z.object({ id: z.string().uuid(), documentId: z.string().uuid(), kind: fxKind, number: z.string(), date: z.string(), party: z.string(), currency: fxCurrency, foreignAmount: z.string(), bookedRate: z.string(), rate: z.string(), gain: z.string() })),
  net: z.string(),
});
export type FxGains = z.infer<typeof fxGains>;
export const fxExports = z.object({
  rows: z.array(
    z.object({
      id: z.string().uuid(),
      number: z.string(),
      date: z.string(),
      party: z.string(),
      country: z.string().nullable(),
      treatment: fxTreatment,
      lutNumber: z.string().nullable(),
      portCode: z.string().nullable(),
      shippingBillNumber: z.string().nullable(),
      shippingBillDate: z.string().nullable(),
      currency: fxCurrency,
      foreignTotal: z.string(),
      taxable: z.string(),
      igst: z.string(),
    }),
  ),
  taxable: z.string(),
  igst: z.string(),
  /** Goods and services invoices with no shipping bill number yet. */
  missingShipping: z.number(),
});
export type FxExports = z.infer<typeof fxExports>;
