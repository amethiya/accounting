import type {
  ErrorReason,
  ReviewDocumentType,
  ReviewEventKind,
  ReviewRoute,
  ReviewSnapshot,
  ReviewState,
  VoucherPreview,
} from '@books/shared';
import type { PoolClient } from 'pg';

import type { AdmissionVia } from '../../common/context.js';
import type { Module, PermissionKey } from '../../db/seeds/permission-matrix.js';

export type { ReviewDocumentType, ReviewEventKind, ReviewRoute, ReviewSnapshot, ReviewState, VoucherPreview };

/**
 * T-1001 D3 — everything an engine function and an adapter receive. The
 * engine never begins, commits or rolls back (D12-1 of T-0801): it runs in
 * the CALLER's request transaction.
 */
export interface ReviewCtx {
  client: PoolClient;
  companyId: string;
  actor: { userId: string; ip?: string; requestId?: string };
  /** `request.tenancy.via` (T-0601 D2). A review call is never made without one. */
  via: AdmissionVia;
  /** The admitting assignment's permission set (T-0601 D4). */
  permissions: ReadonlySet<PermissionKey>;
  /** M20: the caller's roles at the admitting scope. Absent = no role, so a level that names one is refused (fail-closed). */
  approver?: Approver;
}

/** M20 */
export interface Approver {
  roleIds: string[];
  /** Business Owner or CA Owner: may stand in for any one level. */
  isOwner: boolean;
}

/** M20: one level of the chain captured at submit. */
export interface ApprovalStep {
  level: number;
  roleId: string;
  roleName: string;
  approvedAt: string | null;
}

/** The part of a context the policy gates need: no permissions, no actor. */
export interface PolicyCtx {
  client: PoolClient;
  companyId: string;
  via: AdmissionVia | null;
}

/** Refreshes the review_items read-model columns. */
export interface ReviewSummary {
  /** At most 200 characters; data, never a translated label. */
  description: string | null;
  counterpartyName: string | null;
  /** YYYY-MM-DD */
  documentDate: string;
  /** Decimal string >= 0, the document's total. */
  amount: string;
  documentNumber: string | null;
}

export interface LoadedDocument {
  /** `editable` = may be submitted or edited. */
  status: 'editable' | 'final';
  /** The module's own version (D12), e.g. the voucher's. */
  version: number;
  authorId: string;
  snapshot: ReviewSnapshot;
  summary: ReviewSummary;
}

export interface ReviewIssue {
  reason: ErrorReason;
  params?: Record<string, string | number>;
}

/** A non-blocking finding. Not an `ErrorReason`: it is stored as a code in `warning_codes`. */
export interface ReviewWarning {
  code: string;
  params?: Record<string, string | number>;
}

/**
 * T-1605 D6: an adapter's optional fallback keys for the author's OWN documents (Q-ROLE-10 A). Used only for submit,
 * resubmit, withdraw, author edit, author discard and read visibility; approve, reject, reviewer edit and bulk approve
 * never use it.
 */
export interface ReviewOwnerKeys {
  create: PermissionKey;
  edit: PermissionKey;
  view: PermissionKey;
  /** True when the document is one the caller owns (e.g. origin `sales` and created by the caller). */
  applies(ctx: ReviewCtx, documentId: string): Promise<boolean>;
}

export interface ReviewAdapter {
  type: ReviewDocumentType;
  /** D6: own-document key fallback (additive; absent for every other adapter). */
  ownerKeys?: ReviewOwnerKeys;
  /** The permission module: keys resolve as `${module}.<action>`. */
  module: Module;
  numbering: 'on_submit' | 'on_approve' | 'none';
  /** REVIEW_DOCUMENT_NOT_FOUND when the document does not exist for this company. */
  load(ctx: ReviewCtx, documentId: string, opts: { lock: boolean }): Promise<LoadedDocument>;
  /** Read-only dry run. */
  validate(ctx: ReviewCtx, documentId: string): Promise<{ blocking: ReviewIssue[]; warnings: ReviewWarning[] }>;
  /** What approval will post; never writes or allocates. */
  toVoucher(ctx: ReviewCtx, documentId: string): Promise<VoucherPreview | null>;
  onSubmitted?(ctx: ReviewCtx, documentId: string): Promise<{ documentNumber?: string }>;
  onApproved(
    ctx: ReviewCtx,
    documentId: string,
    opts: { approvedBy: string },
  ): Promise<{ voucherId?: string; voucherNumber?: string; documentNumber?: string }>;
  onRejected?(ctx: ReviewCtx, documentId: string): Promise<void>;
  onWithdrawn?(ctx: ReviewCtx, documentId: string): Promise<void>;
  onDiscarded(ctx: ReviewCtx, documentId: string, opts: { reason: string | null }): Promise<'discarded' | 'voided'>;
}

/** D14: announced after COMMIT only. */
export interface ReviewDomainEvent {
  /** `commented` is announced only (T-1003): comments are not timeline events. */
  kind: ReviewEventKind | 'commented';
  /** Set for `commented`: M16 sends an internal note only to the firm side. */
  visibility?: 'shared' | 'internal';
  companyId: string;
  itemId: string;
  documentType: string;
  documentId: string;
  actorId: string;
  submittedBy: string | null;
  createdBy: string;
  route: ReviewRoute;
  caFirmId: string | null;
  at: string;
}

export type ReviewEventHandler = (event: ReviewDomainEvent) => void | Promise<void>;

/** The `review_items` row, camel-cased. Timestamps are ISO strings, `document_date` is YYYY-MM-DD. */
export interface ReviewItemRow {
  id: string;
  companyId: string;
  documentType: string;
  documentId: string;
  module: string;
  state: ReviewState;
  version: number;
  policy: 'practice' | 'internal' | 'none';
  policySource: 'override' | 'company' | 'auto';
  route: ReviewRoute;
  caFirmId: string | null;
  routeFallback: boolean;
  submissionCount: number;
  createdBy: string;
  submittedBy: string | null;
  submittedAt: string | null;
  reviewStartedAt: string | null;
  reviewStartedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  stateChangedAt: string;
  description: string | null;
  counterpartyName: string | null;
  documentDate: string;
  amount: string;
  documentNumber: string | null;
  voucherId: string | null;
  voucherNumber: string | null;
  warningCodes: string[];
  commentCount: number;
  internalCommentCount: number;
  /** M20: empty chain = one approval is enough. */
  approvalRuleName: string | null;
  approvalChain: ApprovalStep[];
  approvalsDone: number;
  approvalUserIds: string[];
}

export interface ReviewHead {
  itemId: string;
  state: ReviewState;
  version: number;
}
