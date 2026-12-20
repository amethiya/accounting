import { z } from 'zod';

import {
  REVIEW_COMMENT_MAX,
  reviewEventKind,
  reviewIssue,
  reviewItemView,
  reviewRoute,
  reviewSnapshot,
  reviewState,
  voucherPreview,
} from './engine.js';
import { paginated } from '../pagination.js';

/**
 * T-1003 — review reads and comments. People are shaped by who is looking
 * (Q-REV-06 A): a viewer admitted through the company sees an accounting
 * firm's staff as the firm; a viewer admitted through a firm sees persons.
 */

export const reviewActor = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('person'), id: z.string().uuid(), name: z.string() }),
  z.object({ kind: z.literal('firm'), id: z.string().uuid(), name: z.string() }),
]);
export type ReviewActor = z.infer<typeof reviewActor>;

export const reviewCommentVisibility = z.enum(['shared', 'internal']);
export type ReviewCommentVisibility = z.infer<typeof reviewCommentVisibility>;

// ------------------------------------------------------------------- query

export const REVIEW_ITEM_SORT_FIELDS = ['submittedAt', 'documentDate', 'amount', 'stateChangedAt'] as const;

/** `?state[]=a&state[]=b`, `?state=a&state=b` and `?state=a,b` all mean the same. */
const multi = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess((v) => {
    if (v === undefined) return undefined;
    const list = Array.isArray(v) ? v : [v];
    return list.flatMap((s) => (typeof s === 'string' ? s.split(',') : [s])).filter((s) => s !== '');
  }, z.array(inner).max(20).optional());

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const reviewItemListQueryShape = z.object({
  state: multi(reviewState),
  documentType: multi(z.string().min(1).max(41)),
  mine: z.enum(['submitted', 'created']).optional(),
  awaiting: z.enum(['me']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  /** `field:asc|desc`; the field is checked by the service (REQUEST_SORT_FIELD_INVALID). */
  sort: z
    .string()
    .regex(/^[a-zA-Z0-9_.]+:(asc|desc)$/)
    .optional(),
});

/** Folds the `name[]` spelling into `name` before validation. */
export const reviewItemListQuery = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.endsWith('[]') ? k.slice(0, -2) : k;
    const prev = out[key];
    out[key] = prev === undefined ? v : [...(Array.isArray(prev) ? prev : [prev]), ...(Array.isArray(v) ? v : [v])];
  }
  return out;
}, reviewItemListQueryShape);
export type ReviewItemListQuery = z.infer<typeof reviewItemListQueryShape>;

// ------------------------------------------------------------------- views

export const reviewReviewer = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('firm'), id: z.string().uuid(), name: z.string() }),
  z.object({ kind: z.literal('company') }),
]);
export type ReviewReviewer = z.infer<typeof reviewReviewer>;

export const reviewItemSummaryView = reviewItemView.extend({
  submittedBy: reviewActor,
  decidedBy: reviewActor.nullable(),
  reviewStartedBy: reviewActor.nullable(),
  reviewer: reviewReviewer,
  canApprove: z.boolean(),
  /** Only for viewers admitted through a firm; absent for the company side. */
  internalCommentCount: z.number().int().optional(),
  /** T-1804: a reviewer edited the document during review ("Changed by your accountant"). Optional and additive. */
  reviewerEdited: z.boolean().optional(),
});
export type ReviewItemSummaryView = z.infer<typeof reviewItemSummaryView>;

export const reviewItemListResponse = paginated(reviewItemSummaryView);
export type ReviewItemListResponse = z.infer<typeof reviewItemListResponse>;

export const reviewCapabilities = z.object({
  canSubmit: z.boolean(),
  canWithdraw: z.boolean(),
  canOpen: z.boolean(),
  canApprove: z.boolean(),
  canReject: z.boolean(),
  editMode: z.enum(['author', 'reviewer']).nullable(),
  canDiscard: z.boolean(),
  canComment: z.boolean(),
  canCommentInternal: z.boolean(),
  directPostAllowed: z.boolean(),
});
export type ReviewCapabilities = z.infer<typeof reviewCapabilities>;

export const reviewManagingFirm = z.object({ id: z.string().uuid(), name: z.string() });

export const reviewItemDetailView = z.object({
  item: reviewItemSummaryView,
  /** Null only when the document no longer exists and the timeline holds no snapshot. */
  snapshot: reviewSnapshot.nullable(),
  previousSnapshot: reviewSnapshot.nullable(),
  voucherPreview: voucherPreview.nullable(),
  /** `reason` carries the warning code for warnings. Null once the item is decided. */
  validation: z.object({ blocking: z.array(reviewIssue), warnings: z.array(reviewIssue) }).nullable(),
  capabilities: reviewCapabilities,
  managingFirm: reviewManagingFirm.nullable(),
});
export type ReviewItemDetailView = z.infer<typeof reviewItemDetailView>;

export const reviewEventView = z.object({
  seq: z.number().int(),
  kind: reviewEventKind,
  fromState: reviewState.nullable(),
  toState: reviewState,
  itemVersion: z.number().int(),
  actor: reviewActor,
  at: z.string(),
  commentId: z.string().uuid().nullable(),
  details: z.record(z.unknown()),
  hasSnapshot: z.boolean(),
});
export type ReviewEventView = z.infer<typeof reviewEventView>;
export const reviewEventListResponse = z.array(reviewEventView);

export const reviewEventSnapshotsView = z.object({
  seq: z.number().int(),
  snapshot: reviewSnapshot.nullable(),
  beforeSnapshot: reviewSnapshot.nullable(),
});
export type ReviewEventSnapshotsView = z.infer<typeof reviewEventSnapshotsView>;

export const reviewEventSeqParams = z.object({ id: z.string().uuid(), seq: z.coerce.number().int().min(1) });
export type ReviewEventSeqParams = z.infer<typeof reviewEventSeqParams>;

export const reviewCommentView = z.object({
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  kind: z.enum(['comment', 'rejection']),
  visibility: reviewCommentVisibility,
  body: z.string(),
  author: reviewActor,
  at: z.string(),
});
export type ReviewCommentView = z.infer<typeof reviewCommentView>;
export const reviewCommentListResponse = z.array(reviewCommentView);

export const createReviewCommentBody = z.object({
  body: z.string().trim().min(1).max(REVIEW_COMMENT_MAX),
  visibility: reviewCommentVisibility,
  parentId: z.string().uuid().optional(),
});
export type CreateReviewCommentBody = z.infer<typeof createReviewCommentBody>;

// ------------------------------------------------------------------ status

export const reviewStatusQuery = z.object({
  documentType: z.string().min(1).max(41),
  documentId: z.string().uuid(),
});
export type ReviewStatusQuery = z.infer<typeof reviewStatusQuery>;

export const reviewStatusView = z.object({
  item: reviewItemSummaryView.nullable(),
  policy: z.object({
    policy: z.enum(['practice', 'internal', 'none']),
    source: z.enum(['override', 'company', 'auto']),
    route: reviewRoute,
    routeFallback: z.boolean(),
    managingFirm: reviewManagingFirm.nullable(),
  }),
  capabilities: reviewCapabilities,
});
export type ReviewStatusView = z.infer<typeof reviewStatusView>;
