import { z } from 'zod';

import { lotPicks, lotPickView } from '../inventory/lots.js';
import { isoDay, optionalDay, optionalId, optionalText, percentString, positiveMoney, positiveQuantity, quantityOrZero, recordIdParams, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

const requiredId = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED);

// ------------------------------------------------------------------ requests to buy

export const REQUISITION_STATUSES = ['draft', 'submitted', 'approved', 'ordered', 'rejected', 'cancelled'] as const;
/** `ordered` is worked out from the purchase orders made, never stored. */
export const requisitionStatus = z.enum(REQUISITION_STATUSES);
export type RequisitionStatus = z.infer<typeof requisitionStatus>;

export const requisitionBody = z
  .object({
    title: recordName(160),
    neededBy: optionalDay,
    notes: optionalText(1000),
    lines: z
      .array(z.object({ itemId: requiredId, quantity: positiveQuantity, rate: positiveQuantity.nullable().default(null), note: optionalText(200) }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(100, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type RequisitionBody = z.infer<typeof requisitionBody>;
export const requisitionUpdateBody = requisitionBody.extend({ version: recordVersion });
export type RequisitionUpdateBody = z.infer<typeof requisitionUpdateBody>;
export const requisitionDecisionBody = z
  .object({ approve: z.boolean(), reason: optionalText(500), version: recordVersion })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.approve && !v.reason) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: VALIDATION_CODES.REQUIRED });
  });
export type RequisitionDecisionBody = z.infer<typeof requisitionDecisionBody>;
/** Orders the chosen lines, or every line not ordered yet, from one supplier as a draft purchase order. */
export const requisitionOrderBody = z.object({ supplierId: requiredId, lineIds: z.array(z.string().uuid()).max(100).default([]) }).strict();
export type RequisitionOrderBody = z.infer<typeof requisitionOrderBody>;
export const requisitionListQuery = recordListQuery.extend({ status: z.enum([...REQUISITION_STATUSES, 'all']).default('all') });
export type RequisitionListQuery = z.infer<typeof requisitionListQuery>;

export const requisitionView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  title: z.string(),
  status: requisitionStatus,
  requestedBy: refView,
  neededBy: z.string().nullable(),
  /** Null to a person who may not see costs. */
  estimate: z.string().nullable(),
  createdAt: z.string(),
  version: z.number(),
});
export type RequisitionView = z.infer<typeof requisitionView>;
export const requisitionDetail = requisitionView.extend({
  notes: z.string().nullable(),
  decision: z.object({ by: z.string(), at: z.string(), reason: z.string().nullable() }).nullable(),
  lines: z.array(
    z.object({
      id: z.string().uuid(),
      item: refView,
      unit: z.string(),
      quantity: z.string(),
      rate: z.string().nullable(),
      note: z.string().nullable(),
      order: z.object({ id: z.string().uuid(), number: z.string().nullable() }).nullable(),
    }),
  ),
});
export type RequisitionDetail = z.infer<typeof requisitionDetail>;

// ------------------------------------------------------------------ goods receipts

export const openOrderQuery = recordListQuery.extend({ show: z.enum(['open', 'late']).default('open') });
export type OpenOrderQuery = z.infer<typeof openOrderQuery>;
/** An issued order with goods still to come, or goods received and not billed yet. */
export const openOrderView = z.object({
  id: z.string().uuid(),
  number: z.string(),
  date: z.string(),
  supplier: refView,
  expectedOn: z.string().nullable(),
  daysLate: z.number(),
  /** Percent of the ordered quantity accepted so far. */
  receivedPercent: z.string(),
  toBill: z.boolean(),
});
export type OpenOrderView = z.infer<typeof openOrderView>;
export const receivableOrder = openOrderView.extend({
  godownId: z.string().uuid().nullable(),
  lines: z.array(
    z.object({ id: z.string().uuid(), item: refView, unit: z.string(), unitFactor: z.string().optional(), freeToCome: z.string().optional(), ordered: z.string(), accepted: z.string(), billed: z.string(), remaining: z.string() }),
  ),
});
export type ReceivableOrder = z.infer<typeof receivableOrder>;

export const goodsReceiptBody = z
  .object({
    orderId: requiredId,
    date: isoDay,
    deliveryNote: optionalText(60),
    godownId: optionalId,
    notes: optionalText(1000),
    lines: z
      .array(z.object({ orderLineId: requiredId, received: quantityOrZero, rejected: quantityOrZero, /** Free goods that came along; left out, the order's share of them. */ free: quantityOrZero.optional(), reason: optionalText(200), lots: lotPicks.optional() }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict()
  .superRefine((v, ctx) => {
    v.lines.forEach((l, i) => {
      if (Number(l.rejected) > Number(l.received)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines', i, 'rejected'], message: VALIDATION_CODES.TOO_LARGE, params: { max: Number(l.received) } });
    });
    if (!v.lines.some((l) => Number(l.received) > 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: VALIDATION_CODES.REQUIRED });
  });
export type GoodsReceiptBody = z.infer<typeof goodsReceiptBody>;

export const goodsReceiptView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  date: z.string(),
  order: z.object({ id: z.string().uuid(), number: z.string() }),
  supplier: refView,
  deliveryNote: z.string().nullable(),
  rejected: z.boolean(),
  status: z.enum(['posted', 'voided']),
  version: z.number(),
});
export type GoodsReceiptView = z.infer<typeof goodsReceiptView>;
export const goodsReceiptDetail = goodsReceiptView.extend({
  godown: refView.nullable(),
  notes: z.string().nullable(),
  voidReason: z.string().nullable(),
  lines: z.array(z.object({ id: z.string().uuid(), item: refView, unit: z.string(), received: z.string(), rejected: z.string(), free: z.string().optional(), reason: z.string().nullable(), lots: z.array(lotPickView).optional() })),
});
export type GoodsReceiptDetail = z.infer<typeof goodsReceiptDetail>;
export const goodsReceiptListQuery = recordListQuery;

// ------------------------------------------------------------------ checking bills against order and receipt

export const BILL_MATCH_ISSUES = ['not_received', 'over_ordered', 'rate'] as const;
export const billMatchIssue = z.enum(BILL_MATCH_ISSUES);
export type BillMatchIssue = z.infer<typeof billMatchIssue>;
export const billMatchStatus = z.enum(['matched', 'difference', 'accepted']);
export type BillMatchStatus = z.infer<typeof billMatchStatus>;
export const billMatchQuery = recordListQuery.extend({ show: z.enum(['difference', 'all']).default('difference') });
export type BillMatchQuery = z.infer<typeof billMatchQuery>;
export const billMatchView = z.object({
  id: z.string().uuid(),
  number: z.string().nullable(),
  supplierBillNumber: z.string().nullable(),
  date: z.string(),
  supplier: refView,
  total: z.string(),
  posted: z.boolean(),
  status: billMatchStatus,
  acceptedReason: z.string().nullable(),
  lines: z.array(
    z.object({
      id: z.string().uuid(),
      item: refView,
      ordered: z.string(),
      accepted: z.string(),
      billed: z.string(),
      orderRate: z.string(),
      billRate: z.string(),
      issues: z.array(billMatchIssue),
    }),
  ),
});
export type BillMatchView = z.infer<typeof billMatchView>;
export const billMatchAcceptBody = z.object({ reason: recordName(500) }).strict();
export type BillMatchAcceptBody = z.infer<typeof billMatchAcceptBody>;

// ------------------------------------------------------------------ suppliers and settings

export const supplierScoreQuery = z.object({ from: isoDay, to: isoDay }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type SupplierScoreQuery = z.infer<typeof supplierScoreQuery>;
export const supplierScoreRow = z.object({
  supplier: refView,
  receipts: z.number(),
  /** Null when none of the orders had an expected date. */
  onTimePercent: z.string().nullable(),
  rejectedPercent: z.string(),
});
export type SupplierScoreRow = z.infer<typeof supplierScoreRow>;

export const procurementSettingsBody = z
  .object({
    /** Requests estimated below this need no approval. */
    autoApproveBelow: positiveMoney.nullable().default(null),
    allowSelfApproval: z.boolean().default(false),
    quantityTolerance: percentString.default('0'),
    rateTolerance: percentString.default('0'),
    /** A bill that differs from its order or receipt cannot be posted until the difference is accepted. */
    holdBills: z.boolean().default(false),
  })
  .strict();
export type ProcurementSettings = z.infer<typeof procurementSettingsBody>;
export const documentMade = recordIdParams;
