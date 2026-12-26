import { z } from 'zod';

import { isoDateString, quantityString, unitCostString } from '../inventory/kinds.js';
import { lineUnitInputs, lineUnitViews } from '../inventory/line-units.js';
import { lotPicks, lotPickView } from '../inventory/lots.js';
import { listQuery } from '../pagination.js';
import { reviewHeadView, reviewState } from '../review/engine.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Sales vocabulary and the pieces every M5 document type shares (T-1301). Money,
 * rates and quantities cross the wire as decimal strings, never JSON numbers
 * (HANDOFF section 9.7). The server computes every amount; a body carries inputs only.
 */

export const SALES_DOC_TYPES = ['quotation', 'proforma_invoice', 'sales_order', 'delivery_challan', 'sales_invoice', 'credit_note'] as const;
export const salesDocType = z.enum(SALES_DOC_TYPES);
export type SalesDocType = z.infer<typeof salesDocType>;

/** Types that post a voucher; the rest are issued (no accounting effect). */
export const POSTING_SALES_DOC_TYPES = ['sales_invoice', 'credit_note'] as const satisfies readonly SalesDocType[];

export const salesDocStatus = z.enum(['draft', 'issued', 'posted', 'discarded', 'voided']);
export type SalesDocStatus = z.infer<typeof salesDocStatus>;

export const salesTaxRegime = z.enum(['intra', 'inter']);
export type SalesTaxRegime = z.infer<typeof salesTaxRegime>;

export const salesLineKind = z.enum(['quantity', 'value']);
export type SalesLineKind = z.infer<typeof salesLineKind>;

export const salesDiscountKind = z.enum(['percent', 'amount']);
export type SalesDiscountKind = z.infer<typeof salesDiscountKind>;

export const quotationOutcome = z.enum(['open', 'accepted', 'declined']);
export type QuotationOutcome = z.infer<typeof quotationOutcome>;

export const creditNoteKind = z.enum(['return', 'adjustment']);
export type CreditNoteKind = z.infer<typeof creditNoteKind>;

/** The Sales feature flags a document type depends on (Settings, T-0902). Invoices and credit notes are always on. */
export const SALES_TYPE_FEATURE = {
  quotation: 'quotations',
  proforma_invoice: 'proforma_invoices',
  sales_order: 'sales_orders',
  delivery_challan: 'delivery_challans',
  sales_invoice: null,
  credit_note: null,
} as const satisfies Record<SalesDocType, string | null>;

/** Number-series key per document type (T-1301 D13). */
export const SALES_SERIES_KEY = {
  quotation: 'sales.quotation',
  proforma_invoice: 'sales.proforma_invoice',
  sales_order: 'sales.sales_order',
  delivery_challan: 'sales.delivery_challan',
  sales_invoice: 'sales.invoice',
  credit_note: 'sales.credit_note',
} as const satisfies Record<SalesDocType, string>;

/** Review-engine document type per sales type (the engine registers them in T-1303 to T-1305). */
export const SALES_REVIEW_TYPE = SALES_DOC_TYPES;

// ----------------------------------------------------------------- shared shapes

export const hsnCodeShape = z.string().trim().regex(/^[0-9]{4,8}$/, VALIDATION_CODES.FORMAT_INVALID);
export const stateCodeDigits = z.string().trim().regex(/^\d{2}$/, VALIDATION_CODES.STATE_CODE_INVALID);

const text500 = z.string().trim().max(500, VALIDATION_CODES.TOO_LONG);
const text2000 = z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG);

/** A discount on a quantity line: a percent (0 to 100) or an amount (0 up to the line's gross). The server checks the bounds. */
export const salesDiscountInput = z.object({ kind: salesDiscountKind, value: unitCostString }).strict();
export type SalesDiscountInput = z.infer<typeof salesDiscountInput>;

export const salesLineInput = z
  .object({
    itemId: z.string().uuid(),
    description: text500.nullish(),
    /** Overrides the item's HSN/SAC (4 to 8 digits). */
    hsnCode: hsnCodeShape.nullish(),
    quantity: quantityString,
    ...lineUnitInputs,
    rate: unitCostString,
    discount: salesDiscountInput.nullish(),
    /** Overrides the item's GST rate: another active `tax_rates` row. */
    taxRateId: z.string().uuid().nullish(),
    godownId: z.string().uuid().nullish(),
    /** The line this one converts from (quotation to order, order to challan, challan to invoice, ...). */
    sourceLineId: z.string().uuid().nullish(),
    /** Batches or serial numbers. Left out, a sale takes the batch that expires first. */
    lots: lotPicks.optional(),
  })
  .strict();
export type SalesLineInput = z.infer<typeof salesLineInput>;

export const salesShipTo = z
  .object({
    name: z.string().trim().max(200, VALIDATION_CODES.TOO_LONG).nullish(),
    address: text500.nullish(),
    stateCode: stateCodeDigits.nullish(),
  })
  .strict();
export type SalesShipTo = z.infer<typeof salesShipTo>;

export const SALES_MAX_LINES = 500;

/** 0 to 100, up to 4 decimals, as a decimal string. */
export const agentCommissionPercent = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, VALIDATION_CODES.RATE_FORMAT_INVALID)
  .refine((v) => Number(v) <= 100, VALIDATION_CODES.TOO_LARGE);

export const salesHeaderFields = {
  date: isoDateString,
  customerId: z.string().uuid(),
  /** Defaults to the customer's state (Q-GST-10 A); a ship-to address never changes it (Q-SAL-02 A). 99 is not valid. */
  placeOfSupply: stateCodeDigits.optional(),
  shipTo: salesShipTo.nullish(),
  pricesIncludeTax: z.boolean().optional(),
  customerReference: z.string().trim().max(60, VALIDATION_CODES.TOO_LONG).nullish(),
  customerReferenceDate: isoDateString.nullish(),
  notes: text2000.nullish(),
  terms: text2000.nullish(),
  godownId: z.string().uuid().nullish(),
  /** The agent or broker who brought the sale. Kept inside the company: never printed on the document. */
  agentId: z.string().uuid().nullish(),
  /** The commission agreed for this sale; left out, the agent's usual rate. */
  agentCommissionPercent: agentCommissionPercent.nullish(),
  lines: z.array(salesLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(SALES_MAX_LINES, VALIDATION_CODES.TOO_MANY),
};

export const salesHeaderInput = z.object(salesHeaderFields).strict();
export type SalesHeaderInput = z.infer<typeof salesHeaderInput>;

export const expectedVersion = z.number().int().min(1);

export const salesExpectedVersionBody = z.object({ expectedVersion }).strict();
export type SalesExpectedVersionBody = z.infer<typeof salesExpectedVersionBody>;

export const salesVoidBody = z
  .object({ expectedVersion, reason: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(500, VALIDATION_CODES.TOO_LONG) })
  .strict();
export type SalesVoidBody = z.infer<typeof salesVoidBody>;

/** Posting or issuing needs an explicit confirmation (HANDOFF section 9.4). */
export const salesPostBody = z.object({ expectedVersion, confirmed: z.literal(true) }).strict();
export type SalesPostBody = z.infer<typeof salesPostBody>;

export const salesIdParams = z.object({ id: z.string().uuid() });

// ----------------------------------------------------------------- warnings and issues

/** Warnings never block drafts, posting or issuing (Q-INV-05 A, Q-ACC-08 A), except a conversion that exceeds its remaining quantity at submit, post or issue. */
export const SALES_WARNING_CODES = [
  'SALES_CREDIT_LIMIT_EXCEEDED',
  'ENTRY_CUSTOMER_OVERDUE',
  'ENTRY_PRICE_CHANGED',
  'SALES_GSTIN_STATE_MISMATCH',
  'SALES_QUOTATION_EXPIRED',
  'SALES_CONVERSION_EXCEEDS_REMAINING',
  'STOCK_GOES_NEGATIVE',
  'STOCK_LOT_MISSING',
  'STOCK_LOT_PROBLEM',
  'DATE_IN_FUTURE',
] as const;

/**
 * Params per warning: SALES_CREDIT_LIMIT_EXCEEDED { limit, outstanding, total };
 * ENTRY_CUSTOMER_OVERDUE { count, amount, since }; ENTRY_PRICE_CHANGED { lineNo };
 * SALES_GSTIN_STATE_MISMATCH { gstinState, stateCode }; SALES_QUOTATION_EXPIRED { validUntil };
 * SALES_CONVERSION_EXCEEDS_REMAINING { lineNo, remaining }; STOCK_GOES_NEGATIVE and DATE_IN_FUTURE
 * keep the T-1201 params.
 */
export const salesWarning = z.object({
  code: z.enum(SALES_WARNING_CODES),
  params: z.record(z.union([z.string(), z.number()])),
});
export type SalesWarning = z.infer<typeof salesWarning>;

/** A blocking problem or a warning on a document: a code (an error reason or a warning code) and its params. */
export const salesIssue = z.object({
  code: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  lineNo: z.number().int().optional(),
});
export type SalesIssue = z.infer<typeof salesIssue>;

export const salesIssues = z.object({ blocking: z.array(salesIssue), warnings: z.array(salesIssue) });
export type SalesIssues = z.infer<typeof salesIssues>;

// ----------------------------------------------------------------- list queries

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

/**
 * Filters shared by every document list. `sort` and `order` follow the endpoint
 * tables (T-1302 #2), so `sort` is a field name here, not `field:dir`.
 */
export const salesDocumentListQuery = listQuery.omit({ sort: true }).extend({
  status: salesDocStatus.optional(),
  reviewState: reviewState.optional(),
  customerId: z.string().uuid().optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  sort: z.enum(['date', 'number', 'grandTotal', 'dueDate']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type SalesDocumentListQuery = z.infer<typeof salesDocumentListQuery>;

export const invoiceListQuery = salesDocumentListQuery.extend({
  dueFrom: isoDateString.optional(),
  dueTo: isoDateString.optional(),
  overdue: booleanQuery.optional(),
  /** Lists a recurring profile's invoices (T-1306). */
  recurringProfileId: z.string().uuid().optional(),
});
export type InvoiceListQuery = z.infer<typeof invoiceListQuery>;

// ----------------------------------------------------------------- views

const amount = z.string();
const nameRef = z.object({ id: z.string().uuid(), name: z.string() });

/** `derivedStatus` carries fulfilment (orders, challans) and outcome (quotations); null for invoices and credit notes (T-1304). */
export const salesDocumentSummary = z.object({
  id: z.string().uuid(),
  docType: salesDocType,
  number: z.string().nullable(),
  date: z.string(),
  status: salesDocStatus,
  customer: nameRef,
  placeOfSupply: z.string(),
  grandTotal: amount,
  dueDate: z.string().nullable(),
  createdBy: nameRef,
  createdAt: z.string(),
  issuedAt: z.string().nullable(),
  review: reviewHeadView.nullable(),
  derivedStatus: z.string().nullable(),
});
export type SalesDocumentSummary = z.infer<typeof salesDocumentSummary>;

export const salesDocumentLineView = z.object({
  id: z.string().uuid(),
  lineNo: z.number().int(),
  lineKind: salesLineKind,
  item: z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), unit: z.string(), itemType: z.enum(['goods', 'service']) }),
  description: z.string().nullable(),
  hsnCode: z.string().nullable(),
  godown: nameRef.nullable(),
  quantity: z.string().nullable(),
  rate: z.string().nullable(),
  discount: salesDiscountInput.nullable(),
  grossAmount: amount,
  discountAmount: amount,
  taxableAmount: amount,
  taxRate: z.object({ id: z.string().uuid(), rate: z.string(), cessRate: z.string() }),
  cgstRate: z.string(),
  cgstAmount: amount,
  sgstRate: z.string(),
  sgstAmount: amount,
  igstRate: z.string(),
  igstAmount: amount,
  cessAmount: amount,
  lineTotal: amount,
  lots: z.array(lotPickView).optional(),
  ...lineUnitViews,
  source: z.object({ documentId: z.string().uuid(), docType: salesDocType, number: z.string().nullable(), lineId: z.string().uuid() }).nullable(),
  fulfilledQuantity: z.string().nullable(),
  creditedQuantity: z.string().nullable(),
  creditedTaxable: z.string().nullable(),
});
export type SalesDocumentLineView = z.infer<typeof salesDocumentLineView>;

export const salesTotalsView = z.object({
  grossTotal: amount,
  discountTotal: amount,
  taxableTotal: amount,
  cgstTotal: amount,
  sgstTotal: amount,
  igstTotal: amount,
  cessTotal: amount,
  roundOff: amount,
  grandTotal: amount,
});
export type SalesTotalsView = z.infer<typeof salesTotalsView>;

/** T-6707: TCS on the invoice, already inside `grandTotal`. */
export const salesTcsView = z.object({ sectionCode: z.string(), rate: z.string(), base: amount, amount });
export type SalesTcsView = z.infer<typeof salesTcsView>;

export const salesBreakupRow = z.object({
  taxRate: z.string(),
  cessRate: z.string(),
  taxable: amount,
  cgst: amount,
  sgst: amount,
  igst: amount,
  cess: amount,
});

const documentRef = z.object({ id: z.string().uuid(), docType: salesDocType, number: z.string().nullable() });

export const salesDocumentDetail = salesDocumentSummary.extend({
  version: z.number().int(),
  customerSnapshot: z.object({ name: z.string(), gstin: z.string().nullable(), stateCode: z.string(), billingAddress: z.string().nullable() }),
  shipTo: z.object({ name: z.string().nullable(), address: z.string().nullable(), stateCode: z.string().nullable() }).nullable(),
  supplier: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable() }),
  taxRegime: salesTaxRegime,
  /** Label only: 'UTGST' when the company is in a UT without a legislature; stored and posted as SGST (Q-SAL-03 A). */
  stateHalfLabel: z.enum(['SGST', 'UTGST']),
  pricesIncludeTax: z.boolean(),
  salesLedger: nameRef.nullable(),
  godown: nameRef.nullable(),
  customerReference: z.string().nullable(),
  customerReferenceDate: z.string().nullable(),
  notes: z.string().nullable(),
  terms: z.string().nullable(),
  validUntil: z.string().nullable(),
  lines: z.array(salesDocumentLineView),
  totals: salesTotalsView,
  tcs: salesTcsView.nullish(),
  breakup: z.array(salesBreakupRow),
  issues: salesIssues,
  links: z.object({
    sources: z.array(documentRef),
    targets: z.array(documentRef.extend({ status: salesDocStatus })),
  }),
  voucher: z.object({ id: z.string().uuid(), number: z.string() }).nullable(),
  /** Only for a caller holding `sales.approve`; the VoucherPreview shape from the review engine. */
  voucherPreview: z.unknown().nullable(),
  voidReason: z.string().nullable(),
  copiedFrom: z.object({ id: z.string().uuid(), number: z.string().nullable() }).nullable(),
  quotationOutcome: quotationOutcome.nullable(),
  closedAt: z.string().nullable(),
  closeReason: z.string().nullable(),
  /** Credit notes only (T-1305). */
  originalInvoice: z.object({ id: z.string().uuid(), number: z.string().nullable(), date: z.string() }).nullable(),
  creditNoteKind: creditNoteKind.nullable(),
  reason: z.string().nullable(),
  recurringProfileId: z.string().uuid().nullable(),
  agent: nameRef.extend({ commissionPercent: z.string() }).nullable(),
});
export type SalesDocumentDetail = z.infer<typeof salesDocumentDetail>;

export const salesWriteResponse = z.object({ document: salesDocumentDetail, warnings: z.array(salesIssue) });
export type SalesWriteResponse = z.infer<typeof salesWriteResponse>;

/** GET /sales/defaults (T-1302 #1). */
export const salesDefaultsView = z.object({
  supplier: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable(), stateHalfLabel: z.enum(['SGST', 'UTGST']) }),
  pricesIncludeTax: z.boolean(),
  roundOff: z.object({ enabled: z.boolean() }),
  defaultPaymentTermsDays: z.number().int(),
  salesLedger: nameRef.nullable(),
  inventoryEnabled: z.boolean(),
  multiGodown: z.boolean(),
  defaultGodown: nameRef.nullable(),
  features: z.object({ quotations: z.boolean(), proformaInvoices: z.boolean(), salesAgents: z.boolean(), salesOrders: z.boolean(), deliveryChallans: z.boolean(), recurringInvoices: z.boolean() }),
});
export type SalesDefaultsView = z.infer<typeof salesDefaultsView>;
