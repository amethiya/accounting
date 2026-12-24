import { z } from 'zod';

import { unsignedMoneyString } from '../masters/common.js';

/**
 * T-1001 — the review pipeline contract (M40). Money is a decimal STRING on
 * the wire (HANDOFF §9.7). The engine owns review state; document content
 * stays in the owning module, which hands the engine a render-ready snapshot.
 */

export const REVIEW_STATES = ['draft', 'submitted', 'returned', 'approved', 'posted', 'discarded', 'voided'] as const;
export const reviewState = z.enum(REVIEW_STATES);
export type ReviewState = z.infer<typeof reviewState>;

export const reviewRoute = z.enum(['practice', 'company']);
export type ReviewRoute = z.infer<typeof reviewRoute>;

export const REVIEW_EVENT_KINDS = [
  'submitted',
  'withdrawn',
  'review_started',
  'author_edited',
  'reviewer_edited',
  'returned',
  'approved',
  'discarded',
  'voided',
  // M20: an approval that is not the last one; the item stays `submitted` and nothing is posted.
  'level_approved',
] as const;
export const reviewEventKind = z.enum(REVIEW_EVENT_KINDS);
export type ReviewEventKind = z.infer<typeof reviewEventKind>;

export const REVIEW_COMMENT_MAX = 2000;
export const REVIEW_DISCARD_REASON_MAX = 500;
/** A serialised snapshot above this is refused by the engine. */
export const REVIEW_SNAPSHOT_MAX_BYTES = 256 * 1024;

// ---------------------------------------------------------------- snapshot

export const reviewFieldKind = z.enum(['text', 'date', 'money', 'number', 'enum', 'ref']);
export type ReviewFieldKind = z.infer<typeof reviewFieldKind>;

const cell = z.object({ value: z.string().nullable(), display: z.string().nullable().optional() });

/** Render-ready, stable keys, so a before/after diff can match fields and rows. */
export const reviewSnapshot = z.object({
  schemaVersion: z.literal(1),
  fields: z.array(
    z.object({
      key: z.string(),
      labelKey: z.string(),
      kind: reviewFieldKind,
      value: z.string().nullable(),
      display: z.string().nullable().optional(),
    }),
  ),
  tables: z.array(
    z.object({
      key: z.string(),
      labelKey: z.string(),
      columns: z.array(z.object({ key: z.string(), labelKey: z.string(), kind: reviewFieldKind })),
      rows: z.array(z.object({ key: z.string(), cells: z.record(cell) })),
    }),
  ),
  totals: z.array(z.object({ key: z.string(), labelKey: z.string(), value: z.string() })),
});
export type ReviewSnapshot = z.infer<typeof reviewSnapshot>;

/** What an approval will post; never written, never numbered. */
export const voucherPreview = z.object({
  type: z.string(),
  date: z.string(),
  narration: z.string().nullable(),
  lines: z.array(
    z.object({
      ledgerId: z.string().uuid(),
      ledgerName: z.string(),
      groupName: z.string(),
      debit: z.string(),
      credit: z.string(),
      narration: z.string().nullable(),
    }),
  ),
  totalDebit: z.string(),
  totalCredit: z.string(),
  balanced: z.boolean(),
});
export type VoucherPreview = z.infer<typeof voucherPreview>;

export const reviewIssue = z.object({
  reason: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
});
export type ReviewIssueView = z.infer<typeof reviewIssue>;

// ------------------------------------------------------------------ bodies

const expectedVersion = z.number().int().min(1);

export const submitReviewBody = z.object({
  documentType: z.string().min(1).max(41),
  documentId: z.string().uuid(),
  documentVersion: z.number().int().min(1),
});
export type SubmitReviewBody = z.infer<typeof submitReviewBody>;

export const withdrawReviewBody = z.object({ expectedVersion });
export type WithdrawReviewBody = z.infer<typeof withdrawReviewBody>;

export const openReviewBody = z.object({});
export type OpenReviewBody = z.infer<typeof openReviewBody>;

/** `confirmed` is checked by the service (REVIEW_NOT_CONFIRMED), so a missing value gets the typed error. */
export const approveReviewBody = z.object({ expectedVersion, confirmed: z.boolean().optional() });
export type ApproveReviewBody = z.infer<typeof approveReviewBody>;

/** The comment is checked by the service (REVIEW_COMMENT_REQUIRED). */
export const rejectReviewBody = z.object({ expectedVersion, comment: z.string().max(REVIEW_COMMENT_MAX).optional() });
export type RejectReviewBody = z.infer<typeof rejectReviewBody>;

export const discardReviewBody = z.object({ expectedVersion, reason: z.string().max(REVIEW_DISCARD_REASON_MAX).optional() });
export type DiscardReviewBody = z.infer<typeof discardReviewBody>;

export const reviewItemIdParams = z.object({ id: z.string().uuid() });
export type ReviewItemIdParams = z.infer<typeof reviewItemIdParams>;

// ------------------------------------------------------------------- views

export const reviewHeadView = z.object({ itemId: z.string().uuid(), state: reviewState, version: z.number().int() });
export type ReviewHeadView = z.infer<typeof reviewHeadView>;

/** M20: the approval chain captured at submit. Shows roles, never people (the timeline shapes people per viewer). */
export const reviewApprovalView = z.object({
  ruleName: z.string(),
  done: z.number().int(),
  total: z.number().int(),
  steps: z.array(z.object({ level: z.number().int(), roleName: z.string(), approvedAt: z.string().nullable() })),
});
export type ReviewApprovalView = z.infer<typeof reviewApprovalView>;

export const reviewItemView = z.object({
  id: z.string().uuid(),
  documentType: z.string(),
  documentId: z.string().uuid(),
  state: reviewState,
  version: z.number().int(),
  route: reviewRoute,
  routeFallback: z.boolean(),
  policy: z.enum(['practice', 'internal', 'none']),
  policySource: z.enum(['override', 'company', 'auto']),
  description: z.string().nullable(),
  counterpartyName: z.string().nullable(),
  documentDate: z.string(),
  amount: unsignedMoneyString,
  documentNumber: z.string().nullable(),
  voucher: z.object({ id: z.string().uuid(), number: z.string().nullable() }).nullable(),
  warningCodes: z.array(z.string()),
  submissionCount: z.number().int(),
  submittedAt: z.string().nullable(),
  reviewStartedAt: z.string().nullable(),
  decidedAt: z.string().nullable(),
  stateChangedAt: z.string(),
  commentCount: z.number().int(),
  /** Null when no approval rule applies (one approval is enough). */
  approval: reviewApprovalView.nullable(),
});
export type ReviewItemView = z.infer<typeof reviewItemView>;

export const reviewItemResponse = z.object({ item: reviewItemView });
export type ReviewItemResponse = z.infer<typeof reviewItemResponse>;

export const reviewApproveResponse = z.object({
  item: reviewItemView,
  voucher: z.object({ id: z.string().uuid(), number: z.string().nullable() }).nullable(),
});
export type ReviewApproveResponse = z.infer<typeof reviewApproveResponse>;

// -------------------------------------------------- T-1004 bulk approve

export const REVIEW_BULK_MAX_ITEMS = 100;

/**
 * The item count is capped by the service (REVIEW_BULK_TOO_MANY, 400 with `max`),
 * and `confirmed` is checked there too (REVIEW_NOT_CONFIRMED), so each gets its typed error.
 */
export const bulkApproveBody = z.object({
  items: z
    .array(z.object({ id: z.string().uuid(), expectedVersion }))
    .min(1)
    .refine((items) => new Set(items.map((i) => i.id)).size === items.length, { message: 'DUPLICATE_ITEM' }),
  confirmed: z.boolean().optional(),
  expected: z.object({ count: z.number().int().min(0), totalAmount: unsignedMoneyString }),
});
export type BulkApproveBody = z.infer<typeof bulkApproveBody>;

export const bulkApproveItemResult = z.object({
  id: z.string().uuid(),
  outcome: z.enum(['approved', 'failed', 'skipped']),
  reason: z.string().optional(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  voucher: z.object({ id: z.string().uuid(), number: z.string().nullable() }).optional(),
  /** M20: approved at this level, and the document still waits for the next one. */
  awaitingNextLevel: z.boolean().optional(),
  version: z.number().int().optional(),
});
export type BulkApproveItemResult = z.infer<typeof bulkApproveItemResult>;

export const bulkApproveResult = z.object({
  results: z.array(bulkApproveItemResult),
  totals: z.object({
    approved: z.object({ count: z.number().int(), totalAmount: unsignedMoneyString }),
    failed: z.number().int(),
    skipped: z.number().int(),
  }),
});
export type BulkApproveResult = z.infer<typeof bulkApproveResult>;
