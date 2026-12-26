import { z } from 'zod';

import { isoDateString, quantityString, unitCostString } from '../inventory/kinds.js';
import { lineUnitInputs, lineUnitViews } from '../inventory/line-units.js';
import { lotPicks, lotPickView } from '../inventory/lots.js';
import { listQuery } from '../pagination.js';
import { reviewHeadView, reviewState } from '../review/engine.js';
import { expectedVersion, hsnCodeShape, salesDiscountInput, salesLineKind, salesTaxRegime } from '../sales/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Purchase vocabulary and the pieces every M6 document type shares (T-1401). Money, rates and
 * quantities cross the wire as decimal strings, never JSON numbers (HANDOFF section 9.7). The server
 * computes every amount; a body carries inputs only. Mirrors `../sales/common.ts` on the supplier side.
 */

export const PURCHASE_DOC_TYPES = ['purchase_order', 'purchase_bill', 'debit_note'] as const;
export const purchaseDocType = z.enum(PURCHASE_DOC_TYPES);
export type PurchaseDocType = z.infer<typeof purchaseDocType>;

/** Types that post a voucher; a purchase order is only issued (no accounting effect). */
export const POSTING_PURCHASE_DOC_TYPES = ['purchase_bill', 'debit_note'] as const satisfies readonly PurchaseDocType[];

export const purchaseDocStatus = z.enum(['draft', 'issued', 'posted', 'discarded', 'voided']);
export type PurchaseDocStatus = z.infer<typeof purchaseDocStatus>;

export const purchaseItcEligibility = z.enum(['eligible', 'ineligible', 'reversal']);
export type PurchaseItcEligibility = z.infer<typeof purchaseItcEligibility>;

export const debitNoteKind = z.enum(['return', 'adjustment']);
export type DebitNoteKind = z.infer<typeof debitNoteKind>;

/** The feature flag a document type depends on (Settings, T-0902). Bills and debit notes are always on. */
export const PURCHASE_TYPE_FEATURE = {
  purchase_order: 'purchase_orders',
  purchase_bill: null,
  debit_note: null,
} as const satisfies Record<PurchaseDocType, string | null>;

/** Number-series key per document type (T-1401 D14). */
export const PURCHASE_SERIES_KEY = {
  purchase_order: 'purchase.order',
  purchase_bill: 'purchase.bill',
  debit_note: 'purchase.debit_note',
} as const satisfies Record<PurchaseDocType, string>;

/** Review-engine document type per purchase type (flipped on by T-1403, T-1404 and T-1405 in their own tickets). */
export const PURCHASE_REVIEW_TYPE = PURCHASE_DOC_TYPES;

// ----------------------------------------------------------------- shared shapes

const text500 = z.string().trim().max(500, VALIDATION_CODES.TOO_LONG);
const text2000 = z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG);
const stateCodeDigits = z.string().trim().regex(/^\d{2}$/, VALIDATION_CODES.STATE_CODE_INVALID);

export const PURCHASE_MAX_LINES = 500;
export const PURCHASE_SUPPLIER_BILL_NUMBER_MAX = 40;

export const purchaseLineInput = z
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
    /** Reverse charge (Q-GST-07 A). Defaults to false. */
    reverseCharge: z.boolean().optional(),
    /** Input tax credit treatment (Q-GST-05 A). Defaults to `eligible`. */
    itcEligibility: purchaseItcEligibility.optional(),
    /** The line this one converts from (order to bill). */
    sourceLineId: z.string().uuid().nullish(),
    /** Batches or serial numbers. Left out, a sale takes the batch that expires first. */
    lots: lotPicks.optional(),
  })
  .strict();
/** The request-body line; `PurchaseLineInput` is the tax computation's line (`gst/purchase.ts`). */
export type PurchaseLineBody = z.infer<typeof purchaseLineInput>;

export const purchaseHeaderFields = {
  date: isoDateString,
  supplierId: z.string().uuid(),
  /** Defaults to the company's state (Q-PUR-19 A). 99 is not valid. */
  placeOfSupply: stateCodeDigits.optional(),
  pricesIncludeTax: z.boolean().optional(),
  roundOffEnabled: z.boolean().optional(),
  supplierReference: z.string().trim().max(60, VALIDATION_CODES.TOO_LONG).nullish(),
  notes: text2000.nullish(),
  godownId: z.string().uuid().nullish(),
  lines: z.array(purchaseLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(PURCHASE_MAX_LINES, VALIDATION_CODES.TOO_MANY),
};

export const purchaseHeaderInput = z.object(purchaseHeaderFields).strict();
export type PurchaseHeaderInput = z.infer<typeof purchaseHeaderInput>;

export const purchaseExpectedVersionBody = z.object({ expectedVersion }).strict();
export type PurchaseExpectedVersionBody = z.infer<typeof purchaseExpectedVersionBody>;

export const purchaseVoidBody = z
  .object({ expectedVersion, reason: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(500, VALIDATION_CODES.TOO_LONG) })
  .strict();
export type PurchaseVoidBody = z.infer<typeof purchaseVoidBody>;

/** Posting or issuing needs an explicit confirmation (HANDOFF section 9.4). */
export const purchasePostBody = z.object({ expectedVersion, confirmed: z.literal(true) }).strict();
export type PurchasePostBody = z.infer<typeof purchasePostBody>;

export const purchaseIdParams = z.object({ id: z.string().uuid() });

// ----------------------------------------------------------------- warnings and issues

/** Warnings never block drafts (Q-INV-05 A, Q-ACC-08 A); a duplicate supplier bill and a conversion over its remaining quantity block at submit and post. */
export const PURCHASE_WARNING_CODES = [
  'PURCHASE_SUPPLIER_BILL_DUPLICATE',
  'PURCHASE_TOTAL_MISMATCH',
  'ENTRY_PRICE_CHANGED',
  'PURCHASE_GSTIN_STATE_MISMATCH',
  'PURCHASE_CONVERSION_EXCEEDS_REMAINING',
  'STOCK_GOES_NEGATIVE',
  'STOCK_LOT_MISSING',
  'STOCK_LOT_PROBLEM',
  'DATE_IN_FUTURE',
] as const;

/**
 * Params per warning: PURCHASE_SUPPLIER_BILL_DUPLICATE { documentId, billId, supplierBillNumber, number ('' for a draft) };
 * PURCHASE_TOTAL_MISMATCH { expected, computed }; PURCHASE_GSTIN_STATE_MISMATCH { gstinState, stateCode };
 * PURCHASE_CONVERSION_EXCEEDS_REMAINING { lineNo, remaining }; STOCK_GOES_NEGATIVE and DATE_IN_FUTURE
 * keep the T-1201 params.
 */
export const purchaseWarning = z.object({
  code: z.enum(PURCHASE_WARNING_CODES),
  params: z.record(z.union([z.string(), z.number()])),
});
export type PurchaseWarning = z.infer<typeof purchaseWarning>;

/** A blocking problem or a warning on a document: a code (an error reason or a warning code) and its params. */
export const purchaseIssue = z.object({
  code: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  lineNo: z.number().int().optional(),
});
export type PurchaseIssue = z.infer<typeof purchaseIssue>;

export const purchaseIssues = z.object({ blocking: z.array(purchaseIssue), warnings: z.array(purchaseIssue) });
export type PurchaseIssues = z.infer<typeof purchaseIssues>;

// ----------------------------------------------------------------- list queries

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Filters shared by every purchase document list. `sort` is a field name here, not `field:dir`. */
export const purchaseDocumentListQuery = listQuery.omit({ sort: true }).extend({
  status: purchaseDocStatus.optional(),
  reviewState: reviewState.optional(),
  supplierId: z.string().uuid().optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  sort: z.enum(['date', 'number', 'grandTotal', 'dueDate', 'supplierBillDate', 'expectedDate']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type PurchaseDocumentListQuery = z.infer<typeof purchaseDocumentListQuery>;

export const billListQuery = purchaseDocumentListQuery.extend({
  dueFrom: isoDateString.optional(),
  dueTo: isoDateString.optional(),
  overdue: booleanQuery.optional(),
});
export type BillListQuery = z.infer<typeof billListQuery>;

// ----------------------------------------------------------------- views

const amount = z.string();
const nameRef = z.object({ id: z.string().uuid(), name: z.string() });

export const purchaseAttachmentView = z.object({
  id: z.string().uuid(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  uploadedBy: nameRef,
  createdAt: z.string(),
});
export type PurchaseAttachmentView = z.infer<typeof purchaseAttachmentView>;

/** `derivedStatus` carries fulfilment for purchase orders (T-1404); null for bills and debit notes. */
export const purchaseDocumentSummary = z.object({
  id: z.string().uuid(),
  docType: purchaseDocType,
  number: z.string().nullable(),
  date: z.string(),
  status: purchaseDocStatus,
  supplier: nameRef,
  supplierBillNumber: z.string().nullable(),
  supplierBillDate: z.string().nullable(),
  placeOfSupply: z.string(),
  grandTotal: amount,
  dueDate: z.string().nullable(),
  /** Purchase orders only (T-4207 D1); null for bills and debit notes. */
  expectedDate: z.string().nullable(),
  attachmentCount: z.number().int(),
  createdBy: nameRef,
  createdAt: z.string(),
  issuedAt: z.string().nullable(),
  review: reviewHeadView.nullable(),
  derivedStatus: z.string().nullable(),
});
export type PurchaseDocumentSummary = z.infer<typeof purchaseDocumentSummary>;

export const purchaseDocumentLineView = z.object({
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
  /** `rate`/`cessRate` are the chosen master rate; `appliedRate`/`appliedCessRate` are what was charged (0 for an unregistered supplier, D5). */
  taxRate: z.object({ id: z.string().uuid(), rate: z.string(), cessRate: z.string(), appliedRate: z.string(), appliedCessRate: z.string() }),
  cgstRate: z.string(),
  cgstAmount: amount,
  sgstRate: z.string(),
  sgstAmount: amount,
  igstRate: z.string(),
  igstAmount: amount,
  cessAmount: amount,
  reverseCharge: z.boolean(),
  itcEligibility: purchaseItcEligibility,
  itcAmount: amount,
  costTaxAmount: amount,
  stockUnitCost: z.string().nullable(),
  lineTotal: amount,
  lots: z.array(lotPickView).optional(),
  ...lineUnitViews,
  source: z.object({ documentId: z.string().uuid(), docType: purchaseDocType, number: z.string().nullable(), lineId: z.string().uuid() }).nullable(),
  /** Quantity billed by live bills, drafts included (they reserve the order). */
  billedQuantity: z.string().nullable(),
  /** Quantity billed by posted bills only (T-4207 D4); orders only. */
  billedPosted: z.string().nullable(),
  returnedQuantity: z.string().nullable(),
  debitedTaxable: z.string().nullable(),
});
export type PurchaseDocumentLineView = z.infer<typeof purchaseDocumentLineView>;

export const purchaseTotalsView = z.object({
  grossTotal: amount,
  discountTotal: amount,
  taxableTotal: amount,
  cgstTotal: amount,
  sgstTotal: amount,
  igstTotal: amount,
  cessTotal: amount,
  rcmCgst: amount,
  rcmSgst: amount,
  rcmIgst: amount,
  rcmCess: amount,
  rcmTaxTotal: amount,
  itcCgst: amount,
  itcSgst: amount,
  itcIgst: amount,
  itcCess: amount,
  itcTotal: amount,
  costTaxTotal: amount,
  roundOff: amount,
  /** The amount payable to the supplier. */
  grandTotal: amount,
});
export type PurchaseTotalsView = z.infer<typeof purchaseTotalsView>;

export const purchaseBreakupRow = z.object({
  taxRate: z.string(),
  cessRate: z.string(),
  reverseCharge: z.boolean(),
  taxable: amount,
  cgst: amount,
  sgst: amount,
  igst: amount,
  cess: amount,
});

const documentRef = z.object({ id: z.string().uuid(), docType: purchaseDocType, number: z.string().nullable() });

export const purchaseDocumentDetail = purchaseDocumentSummary.extend({
  version: z.number().int(),
  supplierSnapshot: z.object({ name: z.string(), gstin: z.string().nullable(), stateCode: z.string(), address: z.string().nullable(), registered: z.boolean() }),
  recipient: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable() }),
  taxRegime: salesTaxRegime,
  /** Label only: 'UTGST' when the supplier's state is a UT without a legislature; stored and posted as SGST. */
  stateHalfLabel: z.enum(['SGST', 'UTGST']),
  pricesIncludeTax: z.boolean(),
  roundOffEnabled: z.boolean(),
  supplierBillTotal: z.string().nullable(),
  purchaseLedger: nameRef.nullable(),
  godown: nameRef.nullable(),
  supplierReference: z.string().nullable(),
  notes: z.string().nullable(),
  terms: z.string().nullable(),
  expectedDate: z.string().nullable(),
  lines: z.array(purchaseDocumentLineView),
  totals: purchaseTotalsView,
  breakup: z.array(purchaseBreakupRow),
  issues: purchaseIssues,
  links: z.object({
    sources: z.array(documentRef),
    targets: z.array(documentRef.extend({ status: purchaseDocStatus })),
  }),
  attachments: z.array(purchaseAttachmentView),
  voucher: z.object({ id: z.string().uuid(), number: z.string() }).nullable(),
  /** Only for a caller holding `purchase.approve`; the VoucherPreview shape from the review engine. */
  voucherPreview: z.unknown().nullable(),
  voidReason: z.string().nullable(),
  closedAt: z.string().nullable(),
  closeReason: z.string().nullable(),
  /** Debit notes only (T-1405). */
  originalBill: z.object({ id: z.string().uuid(), number: z.string().nullable(), supplierBillNumber: z.string().nullable(), date: z.string() }).nullable(),
  kind: debitNoteKind.nullable(),
  reason: z.string().nullable(),
});
export type PurchaseDocumentDetail = z.infer<typeof purchaseDocumentDetail>;

export const purchaseWriteResponse = z.object({ document: purchaseDocumentDetail, warnings: z.array(purchaseIssue) });
export type PurchaseWriteResponse = z.infer<typeof purchaseWriteResponse>;

/** GET /purchase/defaults (T-1402 #1). */
export const purchaseDefaultsView = z.object({
  recipient: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable(), stateHalfLabel: z.enum(['SGST', 'UTGST']) }),
  pricesIncludeTax: z.boolean(),
  roundOff: z.object({ enabled: z.boolean() }),
  defaultPaymentTermsDays: z.number().int(),
  purchaseLedger: nameRef.nullable(),
  inventoryEnabled: z.boolean(),
  multiGodown: z.boolean(),
  defaultGodown: nameRef.nullable(),
  features: z.object({ purchaseOrders: z.boolean() }),
});
export type PurchaseDefaultsView = z.infer<typeof purchaseDefaultsView>;
