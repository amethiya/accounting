import { z } from 'zod';

import { GSTIN_SHAPE_RE, gst2bRowView } from './gstr2b.js';
import { gstItcBasis } from './settings.js';
import { paginated } from '../../pagination.js';

/**
 * T-1906: GSTR-2B to books ITC match. One status per line (D6); decisions are keyed by the 2B `row_key` (D5), so a
 * decision survives a re-upload of the same month.
 */

export const ITC_MATCH_STATUSES = ['matched', 'matched_manual', 'mismatch', 'probable', 'portal_only', 'ignored', 'books_only'] as const;
export type ItcMatchStatus = (typeof ITC_MATCH_STATUSES)[number];

export const ITC_IGNORE_REASONS = ['not_our_purchase', 'duplicate_in_2b', 'claim_later', 'other'] as const;
export type ItcIgnoreReason = (typeof ITC_IGNORE_REASONS)[number];

export const ITC_MATCH_FLAGS = ['date_differs', 'itc_not_available', 'past_itc_deadline'] as const;
export type ItcMatchFlag = (typeof ITC_MATCH_FLAGS)[number];

export const ITC_DOCUMENT_TYPES = ['purchase_bill', 'debit_note', 'expense'] as const;
export type ItcDocumentType = (typeof ITC_DOCUMENT_TYPES)[number];

export const ITC_DECISION_ACTIONS = ['link', 'accept', 'ignore'] as const;
export type ItcDecisionAction = (typeof ITC_DECISION_ACTIONS)[number];

/** Why a decision was refused (`GST_ITC_DECISION_INVALID.reason`). */
export const ITC_DECISION_INVALID_REASONS = [
  'document_required',
  'reason_required',
  'supplier_mismatch',
  'nothing_to_accept',
  'not_portal_only',
  'no_supplier_gstin',
] as const;
export type ItcDecisionInvalidReason = (typeof ITC_DECISION_INVALID_REASONS)[number];

const money = z.string();
const monthPeriod = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'must be YYYY-MM');

export const itcHeads = z.object({ igst: money, cgst: money, sgst: money, cess: money });
export type ItcHeads = z.infer<typeof itcHeads>;

const statusList = z.preprocess(
  (v) => (typeof v === 'string' ? v.split(',').filter((s) => s !== '') : v),
  z.array(z.enum(ITC_MATCH_STATUSES)).min(1).max(ITC_MATCH_STATUSES.length),
);

export const itcMatchSummaryQuery = z.object({ period: monthPeriod });
export type ItcMatchSummaryQuery = z.infer<typeof itcMatchSummaryQuery>;

export const itcMatchQuery = z.object({
  period: monthPeriod,
  status: statusList.optional(),
  supplierGstin: z.string().trim().toUpperCase().regex(GSTIN_SHAPE_RE).optional(),
  search: z.string().trim().min(2).max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type ItcMatchQuery = z.infer<typeof itcMatchQuery>;

export const itcBooksView = z.object({
  documentType: z.enum(ITC_DOCUMENT_TYPES),
  id: z.string().uuid(),
  number: z.string().nullable(),
  supplierBillNumber: z.string().nullable(),
  date: z.string(),
  supplierBillDate: z.string().nullable(),
  supplierName: z.string(),
  supplierGstin: z.string().nullable(),
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
  eligibleItc: itcHeads,
});
export type ItcBooksView = z.infer<typeof itcBooksView>;

export const itcDifferences = z.object({ taxable: money, igst: money, cgst: money, sgst: money, cess: money });
export type ItcDifferences = z.infer<typeof itcDifferences>;

export const itcDecisionView = z.object({
  action: z.enum(ITC_DECISION_ACTIONS),
  reason: z.enum(ITC_IGNORE_REASONS).nullable(),
  note: z.string().nullable(),
  decidedBy: z.object({ id: z.string().uuid(), name: z.string() }),
  decidedAt: z.string(),
});
export type ItcDecisionView = z.infer<typeof itcDecisionView>;

export const itcMatchRow = z.object({
  /** The 2B `row_key`, or `doc:<id>` for a books document the supplier has not reported. */
  key: z.string(),
  status: z.enum(ITC_MATCH_STATUSES),
  flags: z.array(z.enum(ITC_MATCH_FLAGS)),
  /** Why a books-only document could not be matched at all (`no_supplier_bill_number`), else null. */
  reason: z.string().nullable(),
  portal: gst2bRowView.nullable(),
  books: itcBooksView.nullable(),
  differences: itcDifferences.nullable(),
  decision: itcDecisionView.nullable(),
  /** `portal_only`: a bill with this supplier and number is already waiting as a draft. */
  draftBillId: z.string().uuid().nullable().optional(),
});
export type ItcMatchRow = z.infer<typeof itcMatchRow>;

export const itcMatchSummaryView = z.object({
  period: z.string(),
  upload: z.object({ id: z.string().uuid(), fileName: z.string(), uploadedAt: z.string() }).nullable(),
  counts: z.record(z.enum(ITC_MATCH_STATUSES), z.number().int()),
  totals: z.object({ portal: itcHeads, booksMatched: itcHeads, claimable: itcHeads, deferred: itcHeads, portalOnly: itcHeads }),
  basis: gstItcBasis,
  fallback: z.boolean(),
});
export type ItcMatchSummaryView = z.infer<typeof itcMatchSummaryView>;

export const itcMatchListResponse = paginated(itcMatchRow).extend({ summary: itcMatchSummaryView });
export type ItcMatchListResponse = z.infer<typeof itcMatchListResponse>;

export const itcRowKeyParams = z.object({ rowKey: z.string().min(1).max(200) });

export const setItcDecisionBody = z.object({
  action: z.enum(ITC_DECISION_ACTIONS),
  documentType: z.enum(ITC_DOCUMENT_TYPES).optional(),
  documentId: z.string().uuid().optional(),
  reason: z.enum(ITC_IGNORE_REASONS).optional(),
  note: z.string().trim().max(300).optional(),
});
export type SetItcDecisionBody = z.infer<typeof setItcDecisionBody>;

export const itcCandidateQuery = z.object({
  period: monthPeriod,
  rowKey: z.string().min(1).max(200),
  search: z.string().trim().min(2).max(60).optional(),
});
export type ItcCandidateQuery = z.infer<typeof itcCandidateQuery>;
export const itcCandidate = itcBooksView;
export type ItcCandidate = ItcBooksView;
export const itcCandidatesResponse = z.object({ items: z.array(itcCandidate) });

/**
 * K2: a bill the supplier reported but nobody entered becomes a draft. The GST file has no items, so the draft holds one
 * line with the reported value and tax; a person checks it before it is posted.
 */
export const DRAFT_BILLS_MAX = 200;
export const makeDraftBillsBody = z.object({
  period: monthPeriod,
  /** Left out = every bill of the month that is not entered, up to the limit. */
  rowKeys: z.array(z.string().min(1).max(200)).min(1).max(DRAFT_BILLS_MAX).optional(),
});
export type MakeDraftBillsBody = z.infer<typeof makeDraftBillsBody>;
export const DRAFT_BILL_SKIP_REASONS = ['already_entered', 'not_waiting', 'not_an_invoice', 'supplier_inactive', 'refused'] as const;
export type DraftBillSkipReason = (typeof DRAFT_BILL_SKIP_REASONS)[number];
export const makeDraftBillsResponse = z.object({
  created: z.array(z.object({ rowKey: z.string(), billId: z.string().uuid(), number: z.string(), supplierName: z.string(), /** More than one GST rate on the bill, or none that fits: the line's rate must be put right. */ checkRate: z.boolean() })),
  skipped: z.array(z.object({ rowKey: z.string(), number: z.string(), supplierName: z.string(), reason: z.enum(DRAFT_BILL_SKIP_REASONS) })),
  newSuppliers: z.number().int(),
  /** Bills beyond the limit, for another go. */
  left: z.number().int(),
});
export type MakeDraftBillsResponse = z.infer<typeof makeDraftBillsResponse>;
