import { z } from 'zod';

import { GST_RETURN_TYPES } from './period.js';
import { gstReturnFrequency } from './settings.js';
import { paginated } from '../../pagination.js';

/**
 * T-1908 - the GST return period lifecycle (open -> prepared -> filed), the drift view and the practice status board.
 * Filing itself happens on the GST portal (Q-EXCL-01 A); we only record that it happened and keep a snapshot (Q-GST-17 A).
 */
export const GST_RETURN_STATUSES = ['open', 'prepared', 'filed'] as const;
export const gstReturnStatus = z.enum(GST_RETURN_STATUSES);
export type GstReturnStatus = z.infer<typeof gstReturnStatus>;
export const gstReturnTypeEnum = z.enum(GST_RETURN_TYPES);

/** Longest note on a period row. */
export const GST_RETURN_NOTE_MAX = 500;
/** A reopen needs a reason at least this long. */
export const GST_RETURN_REASON_MIN = 10;
/** ARN: 15 upper-case letters and digits. */
export const GST_ARN_RE = /^[A-Z0-9]{15}$/;

const money = z.string();

export const gstReturnDue = z.object({
  date: z.string(),
  overdue: z.boolean(),
});

export const gstReturnPeriodView = z.object({
  returnType: gstReturnTypeEnum,
  period: z.string(),
  label: z.string(),
  status: gstReturnStatus,
  preparedAt: z.string().nullable(),
  preparedBy: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  filedAt: z.string().nullable(),
  filedBy: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  filedOn: z.string().nullable(),
  arn: z.string().nullable(),
  note: z.string().nullable(),
  setoffVoucherId: z.string().uuid().nullable(),
  paymentVoucherId: z.string().uuid().nullable(),
  due: gstReturnDue,
  /** Null when not computed (open periods, or older than 18 months). */
  driftCount: z.number().int().nullable(),
  /** 0 for a period that has never had a transition. */
  version: z.number().int(),
});
export type GstReturnPeriodView = z.infer<typeof gstReturnPeriodView>;

export const gstReturnListQuery = z.object({
  /** Financial-year START year; default the current one. */
  fy: z.coerce.number().int().min(2017).max(2200).optional(),
});
export type GstReturnListQuery = z.infer<typeof gstReturnListQuery>;

export const gstReturnListResponse = z.object({
  fy: z.number().int(),
  frequency: gstReturnFrequency,
  periods: z.array(z.object({ period: z.string(), label: z.string(), gstr1: gstReturnPeriodView, gstr3b: gstReturnPeriodView })),
});
export type GstReturnListResponse = z.infer<typeof gstReturnListResponse>;

export const gstReturnParams = z.object({
  type: z.string().trim().min(1).max(20),
  period: z.string().trim().min(1).max(10),
});
export type GstReturnParams = z.infer<typeof gstReturnParams>;

/**
 * `filedOn`, `arn` and `reason` stay plain strings so a wrong value gets its own GST reason (422) rather than a
 * generic validation error.
 */
export const transitionGstReturnBody = z.object({
  expectedVersion: z.number().int().min(0),
  filedOn: z.string().max(10).optional(),
  arn: z.string().trim().max(40).optional(),
  note: z.string().trim().max(GST_RETURN_NOTE_MAX).optional(),
  reason: z.string().trim().max(500).optional(),
});
export type TransitionGstReturnBody = z.infer<typeof transitionGstReturnBody>;

// ---------------------------------------------------------------------------------------------- drift

export const gstDriftDocTypes = ['sales_invoice', 'credit_note', 'purchase_bill', 'debit_note', 'expense', 'gst_advance', 'gst_advance_use'] as const;

export const gstDriftFacts = z.object({
  date: z.string(),
  gstin: z.string().nullable(),
  placeOfSupply: z.string(),
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
});
export type GstDriftFacts = z.infer<typeof gstDriftFacts>;

export const gstDriftDoc = z.object({
  type: z.enum(gstDriftDocTypes),
  id: z.string().uuid(),
  number: z.string().nullable(),
  date: z.string(),
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
  /** Issued by an online shop: it has no page of its own in the app. */
  viaShop: z.boolean().optional(),
});
export type GstDriftDoc = z.infer<typeof gstDriftDoc>;

export const gstDriftView = z.object({
  returnType: gstReturnTypeEnum,
  period: z.string(),
  status: gstReturnStatus,
  snapshotAt: z.string(),
  added: z.array(gstDriftDoc),
  removed: z.array(gstDriftDoc),
  changed: z.array(gstDriftDoc.extend({ before: gstDriftFacts, after: gstDriftFacts })),
  /** Current minus snapshot, per head, over the figures the snapshot summarises. */
  totalsDelta: z.object({ taxable: money, igst: money, cgst: money, sgst: money, cess: money }),
});
export type GstDriftView = z.infer<typeof gstDriftView>;

// ----------------------------------------------------------------------------------- practice board

/**
 * `pending` = a return still open, `prepared` = a return prepared, `filed` = every return filed, `overdue` = a return past due.
 * The rest (T-1915) match the `summary` counts one to one, so a tile lists exactly the clients it counts:
 * `unfiled` (open or prepared), `gstr1_filed`, `gstr3b_filed`, `not_registered`.
 */
export const PRACTICE_GST_STATUS_FILTERS = ['pending', 'prepared', 'filed', 'overdue', 'unfiled', 'gstr1_filed', 'gstr3b_filed', 'not_registered'] as const;
export type PracticeGstStatusFilter = (typeof PRACTICE_GST_STATUS_FILTERS)[number];

export const practiceGstStatusQuery = z.object({
  /** `YYYY-MM` or `YYYY-Qn`; default the previous month (the return currently being filed). */
  period: z.string().trim().max(10).optional(),
  status: z.enum(PRACTICE_GST_STATUS_FILTERS).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type PracticeGstStatusQuery = z.infer<typeof practiceGstStatusQuery>;

export const practiceGstReturnCell = z.object({
  status: gstReturnStatus,
  filedOn: z.string().nullable(),
  due: z.string(),
  overdue: z.boolean(),
});
export type PracticeGstReturnCell = z.infer<typeof practiceGstReturnCell>;

export const practiceGstStatusRow = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string(), gstin: z.string().nullable(), stateCode: z.string().nullable() }),
  registered: z.boolean(),
  frequency: gstReturnFrequency,
  /** The period this row reports: the quarter for a quarterly client. */
  period: z.string(),
  gstr1: practiceGstReturnCell.nullable(),
  gstr3b: practiceGstReturnCell.nullable(),
  lastActivityAt: z.string().nullable(),
});
export type PracticeGstStatusRow = z.infer<typeof practiceGstStatusRow>;

export const practiceGstStatusResponse = paginated(practiceGstStatusRow).extend({
  summary: z.object({
    clients: z.number().int(),
    gstr1Filed: z.number().int(),
    gstr3bFiled: z.number().int(),
    pending: z.number().int(),
    overdue: z.number().int(),
    notRegistered: z.number().int(),
  }),
});
export type PracticeGstStatusResponse = z.infer<typeof practiceGstStatusResponse>;

// ------------------------------------------------------------------------------------------ helpers

/** The financial-year quarter (`YYYY-Qn`, YYYY = FY start year) containing a calendar month `YYYY-MM`. */
export function quarterOfMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const fy = m >= 4 ? year : year - 1;
  const idx = (m + 8) % 12; // April = 0
  return `${fy}-Q${Math.floor(idx / 3) + 1}`;
}

/** The due date of a return: day `dueDay` of the month after the period's last month. */
export function dueDateOf(lastMonth: string, dueDay: number): string {
  const y = Number(lastMonth.slice(0, 4));
  const m = Number(lastMonth.slice(5, 7));
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
}
