import { type ApproveReviewBody, type DiscardReviewBody, type RejectReviewBody, type ReviewApproveResponse, type ReviewDocumentType, type ReviewItemView, type SubmitReviewBody, type WithdrawReviewBody } from '@books/shared';
import type { PoolClient } from 'pg';
import type { PolicyCtx, ReviewAdapter, ReviewCtx, ReviewHead, ReviewItemRow, ReviewSnapshot } from './review.types.js';
import type { AdmissionVia, TenancyContext } from '../../common/context.js';
export { registerReviewAdapter } from './review.registry.js';
export { onReviewEvent, emitReviewEvent } from './review.hooks.js';
export type { ReviewAdapter, ReviewCtx, PolicyCtx } from './review.types.js';
/**
 * THE review engine (T-1001). It owns review STATE and the append-only
 * timeline, never document content: content stays in the owning module,
 * which registers an adapter (D3). Every function runs in the CALLER's
 * request transaction and never begins or commits (D12-1 of T-0801), so an
 * approval that fails in `postVoucher` rolls the whole approval back.
 *
 * Lock order everywhere (D11): the per-document advisory lock, then the
 * `review_items` row FOR UPDATE, then the adapter's document row (inside
 * `adapter.load({ lock: true })`).
 *
 * Posting happens only on an explicit approve action carrying `confirmed:
 * true` and the version the reviewer saw (HANDOFF §9.4), through the one
 * posting path (`adapter.onApproved` -> accounting `postDraftVoucher`). Every
 * transition is audited with `recordOn` (HANDOFF §9.3) and announced to the
 * notification hooks after COMMIT only (D14).
 */
/**
 * Builds the context from what a controller has (the request's client and
 * tenancy). Resolves the caller's permission set against the ADMITTING
 * assignment (T-0601 D4), fail-closed: no `via` is no review call.
 */
export declare function buildReviewCtx(input: {
    client: PoolClient;
    companyId: string;
    userId: string;
    ip?: string;
    requestId?: string;
    tenancy: TenancyContext;
}): Promise<ReviewCtx>;
export declare function requireKey(ctx: ReviewCtx, key: string): void;
/**
 * T-1605 D6: `requireKey` for an AUTHOR action (submit, resubmit, withdraw, author edit, author discard). When the caller
 * lacks the primary key, the adapter's `ownerKeys` fallback applies if it names the same action and `applies` is true.
 */
export declare function requireAuthorKey(ctx: ReviewCtx, adapter: ReviewAdapter, action: 'create' | 'edit', documentId: string): Promise<void>;
export declare const keyOf: (adapter: Pick<ReviewAdapter, "module">, action: "create" | "edit" | "delete" | "approve") => string;
export declare function isReviewSide(ctx: Pick<ReviewCtx, 'via'>): boolean;
export declare function toView(item: ReviewItemRow): ReviewItemView;
/**
 * D5 — who is a reviewer of a `submitted` item (the effective route). While a
 * practice-routed item's engagement is still the company's active managing
 * engagement, only callers admitted via that firm. Otherwise (company route,
 * or the engagement ended or was revoked) the company's own people and any
 * firm with an active engagement (Q-REV-21 A). Partner and platform
 * admissions are never reviewers. Lazy: no write when an engagement ends.
 */
export declare function isReviewerWith(ctx: Pick<ReviewCtx, 'via'>, item: ReviewItemRow, managing: {
    caFirmId: string;
} | null): boolean;
/** D7 maker-checker: neither the submitter nor the author reviews their own document. */
export declare function assertNotMaker(ctx: ReviewCtx, item: ReviewItemRow): void;
/** D4: the routing a resolved policy yields. Pure, shared by submit and the status read. */
export declare function routingFrom(res: {
    policy: 'practice' | 'internal' | 'none';
    source: 'override' | 'company' | 'auto';
    managingFirm: {
        id: string;
        name: string;
    } | null;
}): {
    policy: "practice";
    policySource: "company" | "override" | "auto";
    route: "practice";
    caFirmId: string;
    routeFallback: boolean;
} | {
    policy: "practice" | "internal" | "none";
    policySource: "company" | "override" | "auto";
    route: "company";
    caFirmId: null;
    routeFallback: boolean;
};
/** D4: routing is captured at submit from the T-0901 effective policy. */
export declare function resolveRouting(ctx: ReviewCtx, documentType: string): Promise<{
    policy: "practice";
    policySource: "company" | "override" | "auto";
    route: "practice";
    caFirmId: string;
    routeFallback: boolean;
} | {
    policy: "practice" | "internal" | "none";
    policySource: "company" | "override" | "auto";
    route: "company";
    caFirmId: null;
    routeFallback: boolean;
}>;
export declare function submit(ctx: ReviewCtx, body: SubmitReviewBody): Promise<{
    item: ReviewItemView;
    created: boolean;
}>;
export declare function withdraw(ctx: ReviewCtx, itemId: string, body: WithdrawReviewBody): Promise<ReviewItemView>;
/** Idempotent; sets `review_started_*` once and appends one `review_started` event. No version change. */
export declare function open(ctx: ReviewCtx, itemId: string): Promise<ReviewItemView>;
export declare function approve(ctx: ReviewCtx, itemId: string, body: ApproveReviewBody): Promise<ReviewApproveResponse>;
/**
 * The one approval path, shared by the single endpoint and bulk approve
 * (T-1004 D2). `skipWarnings` (bulk only, D3) refuses a document whose fresh
 * `validate` returns any warning, BEFORE anything is posted.
 */
export declare function approveOne(ctx: ReviewCtx, itemId: string, body: ApproveReviewBody, opts: {
    skipWarnings?: boolean;
}): Promise<ReviewApproveResponse>;
export declare function reject(ctx: ReviewCtx, itemId: string, body: RejectReviewBody): Promise<ReviewItemView>;
export declare function discard(ctx: ReviewCtx, itemId: string, body: DiscardReviewBody): Promise<ReviewItemView>;
export type ContentEditMode = 'unreviewed' | 'author' | 'reviewer';
/**
 * Called by the owning module's edit route BEFORE it edits a document. Locks
 * (D11) and answers who is editing: `unreviewed` (never submitted), `author`
 * (draft or returned, needs `<module>.edit`) or `reviewer` (a submitted item,
 * needs `<module>.approve`, D6). Everyone else is refused.
 */
export declare function beginContentEdit(ctx: ReviewCtx, documentType: ReviewDocumentType, documentId: string): Promise<{
    mode: ContentEditMode;
    itemId: string | null;
}>;
/**
 * Called by the owning module AFTER it edited the document. Bumps the item
 * version, refreshes the summary columns and appends `reviewer_edited`
 * (before and after snapshots: the client's diff, Q-REV-05 A) or
 * `author_edited` (after only).
 */
export declare function recordContentEdit(ctx: ReviewCtx, documentType: ReviewDocumentType, documentId: string, edit: {
    mode: ContentEditMode;
    before: ReviewSnapshot;
    after: ReviewSnapshot;
}): Promise<void>;
/** Called by a module's own void of a posted document: the item becomes `voided` in the same transaction. */
export declare function markVoided(ctx: ReviewCtx, documentType: ReviewDocumentType, documentId: string, reason: string): Promise<void>;
export declare function getReviewHead(client: PoolClient, companyId: string, documentType: string, documentId: string): Promise<ReviewHead | null>;
/** One batched lookup for a page of documents (no N+1). */
export declare function getReviewHeads(client: PoolClient, companyId: string, documentType: string, documentIds: string[]): Promise<Map<string, ReviewHead>>;
/** T-1302: document ids of `documentType` whose review item is in `state` (list filter for the owning module). */
export declare function getDocumentIdsByState(client: PoolClient, companyId: string, documentType: string, state: string): Promise<string[]>;
/**
 * T-1002 D3 — runs before every DIRECT post of a reviewable document. Practice
 * review with an active managing engagement: only a caller admitted via that
 * firm (the firm is the reviewer). Practice without an engaged firm, or
 * internal: refused for everyone (an approver must submit, someone else
 * approves). `none`: allowed (the route's own key still applies).
 */
export declare function directPostAllowedBy(res: {
    policy: 'practice' | 'internal' | 'none';
    managingFirm: {
        id: string;
    } | null;
}, via: AdmissionVia | null): boolean;
export declare function assertDirectPostAllowed(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<void>;
/**
 * The practice-control gate (T-1002 D4 and D8): while the company's effective
 * policy for the type is practice with an active managing engagement, only a
 * caller admitted via the managing firm passes. Under internal, none, or
 * practice with no engaged firm the existing permission keys decide.
 */
export declare function assertPracticeControlled(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<void>;
/** T-1002 D4: editing, voiding or reversing a POSTED document. */
export declare function assertPostedChangeAllowed(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<void>;
