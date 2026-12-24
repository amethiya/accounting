import {
  REVIEW_SNAPSHOT_MAX_BYTES,
  type ApproveReviewBody,
  type DiscardReviewBody,
  type RejectReviewBody,
  type ReviewApproveResponse,
  type ReviewDocumentType,
  type ReviewItemView,
  type SubmitReviewBody,
  type WithdrawReviewBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import * as approvals from './review.approvals.service.js';
import { withReviewErrors } from './review.errors.js';
import { emitReviewEvent } from './review.hooks.js';
import { getReviewAdapter } from './review.registry.js';
import * as repo from './review.repository.js';
import type {
  PolicyCtx,
  ReviewAdapter,
  ReviewCtx,
  ReviewEventKind,
  ReviewHead,
  ReviewItemRow,
  ReviewSnapshot,
  ReviewState,
} from './review.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { AdmissionVia, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as settingsService from '../settings/settings.service.js';
import { assertDocumentChangeAllowed } from '../subscriptions/subscriptions.entitlements.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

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

// ------------------------------------------------------------------ context

/**
 * Builds the context from what a controller has (the request's client and
 * tenancy). Resolves the caller's permission set against the ADMITTING
 * assignment (T-0601 D4), fail-closed: no `via` is no review call.
 */
export async function buildReviewCtx(input: {
  client: PoolClient;
  companyId: string;
  userId: string;
  ip?: string;
  requestId?: string;
  tenancy: TenancyContext;
}): Promise<ReviewCtx> {
  const via = input.tenancy.via;
  if (!via) throw new AppError('REVIEW_ADMISSION_NOT_ALLOWED');
  const keys = await rbacService.getEffectivePermissions(input.userId, via.scopeType, via.scopeId);
  return {
    client: input.client,
    companyId: input.companyId,
    actor: {
      userId: input.userId,
      ...(input.ip !== undefined ? { ip: input.ip } : {}),
      ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
    },
    via,
    permissions: new Set(keys),
    approver: await approvals.approverOf(input.client, input.userId, via),
  };
}

export function requireKey(ctx: ReviewCtx, key: string): void {
  if (!ctx.permissions.has(key as PermissionKey)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}

/**
 * T-1605 D6: `requireKey` for an AUTHOR action (submit, resubmit, withdraw, author edit, author discard). When the caller
 * lacks the primary key, the adapter's `ownerKeys` fallback applies if it names the same action and `applies` is true.
 */
export async function requireAuthorKey(ctx: ReviewCtx, adapter: ReviewAdapter, action: 'create' | 'edit', documentId: string): Promise<void> {
  const primary = keyOf(adapter, action);
  if (ctx.permissions.has(primary as PermissionKey)) return;
  const owner = adapter.ownerKeys;
  if (owner && ctx.permissions.has(owner[action]) && (await owner.applies(ctx, documentId))) return;
  throw new AppError('RBAC_PERMISSION_MISSING', { permission: primary });
}

export const keyOf = (adapter: Pick<ReviewAdapter, 'module'>, action: 'create' | 'edit' | 'delete' | 'approve'): string => `${adapter.module}.${action}`;

/** Review routes declare only `company.view`, so the plan check of the document's own module runs here (T-2202). */
const assertPlanAllows = (ctx: ReviewCtx, adapter: Pick<ReviewAdapter, 'module'>): Promise<void> =>
  assertDocumentChangeAllowed(ctx.client, ctx.companyId, ctx.via, adapter.module);

export function isReviewSide(ctx: Pick<ReviewCtx, 'via'>): boolean {
  return ctx.via.scopeType === 'company' || ctx.via.scopeType === 'ca_firm';
}

// -------------------------------------------------------------------- views

export function toView(item: ReviewItemRow): ReviewItemView {
  return {
    id: item.id,
    documentType: item.documentType,
    documentId: item.documentId,
    state: item.state,
    version: item.version,
    route: item.route,
    routeFallback: item.routeFallback,
    policy: item.policy,
    policySource: item.policySource,
    description: item.description,
    counterpartyName: item.counterpartyName,
    documentDate: item.documentDate,
    amount: item.amount,
    documentNumber: item.documentNumber,
    voucher: item.voucherId ? { id: item.voucherId, number: item.voucherNumber } : null,
    warningCodes: item.warningCodes,
    submissionCount: item.submissionCount,
    submittedAt: item.submittedAt,
    reviewStartedAt: item.reviewStartedAt,
    decidedAt: item.decidedAt,
    stateChangedAt: item.stateChangedAt,
    commentCount: item.commentCount,
    approval: approvals.approvalView(item),
  };
}

// ------------------------------------------------------------------ authority

/**
 * D5 — who is a reviewer of a `submitted` item (the effective route). While a
 * practice-routed item's engagement is still the company's active managing
 * engagement, only callers admitted via that firm. Otherwise (company route,
 * or the engagement ended or was revoked) the company's own people and any
 * firm with an active engagement (Q-REV-21 A). Partner and platform
 * admissions are never reviewers. Lazy: no write when an engagement ends.
 */
export function isReviewerWith(ctx: Pick<ReviewCtx, 'via'>, item: ReviewItemRow, managing: { caFirmId: string } | null): boolean {
  if (!isReviewSide(ctx)) return false;
  if (item.route === 'practice' && managing && managing.caFirmId === item.caFirmId) {
    return ctx.via.scopeType === 'ca_firm' && ctx.via.scopeId === item.caFirmId;
  }
  return true;
}

/** T-2601: the item row for the alert job (its own company session, no caller). Never returned to a client as is. */
export async function findItemForAlert(client: PoolClient, companyId: string, itemId: string): Promise<ReviewItemRow | null> {
  return repo.findById(client, companyId, itemId);
}

export { approvalsNeedingRole, levelApprovers } from './review.approvals.service.js';

const managingOf = async (ctx: ReviewCtx, item: ReviewItemRow) =>
  item.route === 'practice' ? tenancyService.getManagingEngagement(ctx.client, ctx.companyId) : null;

async function isReviewer(ctx: ReviewCtx, item: ReviewItemRow): Promise<boolean> {
  return isReviewSide(ctx) && isReviewerWith(ctx, item, await managingOf(ctx, item));
}

async function assertReviewer(ctx: ReviewCtx, item: ReviewItemRow): Promise<void> {
  if (!(await isReviewer(ctx, item))) throw new AppError('REVIEW_NOT_REVIEWER', { route: item.route });
}

/** D7 maker-checker: neither the submitter nor the author reviews their own document. */
export function assertNotMaker(ctx: ReviewCtx, item: ReviewItemRow): void {
  if (ctx.actor.userId === item.submittedBy || ctx.actor.userId === item.createdBy) {
    throw new AppError('REVIEW_SELF_APPROVAL_FORBIDDEN');
  }
}

function assertVersion(item: ReviewItemRow, expected: number): void {
  if (item.version !== expected) throw new AppError('REVIEW_VERSION_CONFLICT', { expected, current: item.version });
}

function assertState(item: ReviewItemRow, allowed: ReviewState[], action: string): void {
  if (!allowed.includes(item.state)) throw new AppError('REVIEW_STATE_INVALID', { state: item.state, action });
}

// ------------------------------------------------------------------- helpers

async function lockedItem(ctx: ReviewCtx, itemId: string): Promise<{ item: ReviewItemRow; adapter: ReviewAdapter }> {
  const probe = await repo.findById(ctx.client, ctx.companyId, itemId);
  if (!probe) throw new AppError('REVIEW_ITEM_NOT_FOUND');
  const adapter = getReviewAdapter(probe.documentType);
  return { item: probe, adapter };
}

/** D11: advisory lock, then the item row FOR UPDATE. */
async function lockItem(ctx: ReviewCtx, probe: ReviewItemRow): Promise<ReviewItemRow> {
  await repo.lockDocument(ctx.client, ctx.companyId, probe.documentType, probe.documentId);
  const item = await repo.findById(ctx.client, ctx.companyId, probe.id, true);
  if (!item) throw new AppError('REVIEW_ITEM_NOT_FOUND');
  return item;
}

function assertSnapshotSize(snapshot: ReviewSnapshot): void {
  if (Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > REVIEW_SNAPSHOT_MAX_BYTES) {
    throw new AppError('INTERNAL_UNEXPECTED', undefined, { cause: new Error('review snapshot exceeds the size limit') });
  }
}

async function appendEvent(
  ctx: ReviewCtx,
  item: ReviewItemRow,
  kind: ReviewEventKind,
  fromState: ReviewState | null,
  extra: { commentId?: string; snapshot?: ReviewSnapshot; beforeSnapshot?: ReviewSnapshot; details?: Record<string, unknown> } = {},
): Promise<void> {
  if (extra.snapshot) assertSnapshotSize(extra.snapshot);
  if (extra.beforeSnapshot) assertSnapshotSize(extra.beforeSnapshot);
  await repo.insertEvent(ctx.client, {
    companyId: ctx.companyId,
    itemId: item.id,
    kind,
    fromState,
    toState: item.state,
    itemVersion: item.version,
    actorId: ctx.actor.userId,
    actorViaType: ctx.via.scopeType,
    actorViaId: ctx.via.scopeId,
    ...(extra.commentId !== undefined ? { commentId: extra.commentId } : {}),
    ...(extra.snapshot !== undefined ? { snapshot: extra.snapshot } : {}),
    ...(extra.beforeSnapshot !== undefined ? { beforeSnapshot: extra.beforeSnapshot } : {}),
    ...(extra.details !== undefined ? { details: extra.details } : {}),
  });
  emitReviewEvent(ctx.client, {
    kind,
    companyId: ctx.companyId,
    itemId: item.id,
    documentType: item.documentType,
    documentId: item.documentId,
    actorId: ctx.actor.userId,
    submittedBy: item.submittedBy,
    createdBy: item.createdBy,
    route: item.route,
    caFirmId: item.caFirmId,
    at: new Date().toISOString(),
  });
}

async function audit(ctx: ReviewCtx, action: string, item: ReviewItemRow, fromState: ReviewState | null): Promise<void> {
  // Never snapshots or comment text (D13).
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'review_item',
      entityId: item.id,
      summary: {
        documentType: item.documentType,
        description: item.description,
        amount: item.amount,
        number: item.voucherNumber ?? item.documentNumber,
        fromState,
        toState: item.state,
        route: item.route,
      },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

/** D4: the routing a resolved policy yields. Pure, shared by submit and the status read. */
export function routingFrom(res: { policy: 'practice' | 'internal' | 'none'; source: 'override' | 'company' | 'auto'; managingFirm: { id: string; name: string } | null }) {
  if (res.policy === 'practice' && res.managingFirm) {
    return { policy: res.policy, policySource: res.source, route: 'practice' as const, caFirmId: res.managingFirm.id, routeFallback: false };
  }
  // Q-REV-20 A: `practice` with no engaged firm still reaches someone: the company's own approvers.
  return {
    policy: res.policy,
    policySource: res.source,
    route: 'company' as const,
    caFirmId: null,
    routeFallback: res.policy === 'practice',
  };
}

/** D4: routing is captured at submit from the T-0901 effective policy. */
export async function resolveRouting(ctx: ReviewCtx, documentType: string) {
  return routingFrom(await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType));
}

function blocked(reason: 'REVIEW_SUBMIT_BLOCKED' | 'REVIEW_APPROVAL_BLOCKED', issue: { reason: string; params?: Record<string, string | number> }): AppError {
  // The wrapped error supplies the status and code; its params ride along for the UI.
  const wrapped = new AppError(issue.reason as never, (issue.params ?? undefined) as never);
  return new AppError(reason, { reason: issue.reason, ...(issue.params ?? {}) }, { wraps: wrapped, cause: wrapped });
}

// -------------------------------------------------------------------- submit

export async function submit(ctx: ReviewCtx, body: SubmitReviewBody): Promise<{ item: ReviewItemView; created: boolean }> {
  return withReviewErrors(async () => {
    if (!isReviewSide(ctx)) throw new AppError('REVIEW_ADMISSION_NOT_ALLOWED');
    const adapter = getReviewAdapter(body.documentType);
    await requireAuthorKey(ctx, adapter, 'create', body.documentId);
    await assertPlanAllows(ctx, adapter);

    await repo.lockDocument(ctx.client, ctx.companyId, body.documentType, body.documentId);
    const existing = await repo.findByDocument(ctx.client, ctx.companyId, body.documentType, body.documentId, true);
    if (existing && existing.state !== 'draft' && existing.state !== 'returned') {
      throw new AppError('REVIEW_STATE_INVALID', { state: existing.state, action: 'submit' });
    }

    const doc = await adapter.load(ctx, body.documentId, { lock: true });
    if (doc.status !== 'editable') throw new AppError('REVIEW_STATE_INVALID', { state: 'final', action: 'submit' });
    if (doc.version !== body.documentVersion) {
      throw new AppError('REVIEW_DOCUMENT_VERSION_CONFLICT', { expected: body.documentVersion, current: doc.version });
    }
    const check = await adapter.validate(ctx, body.documentId);
    const first = check.blocking[0];
    if (first) throw blocked('REVIEW_SUBMIT_BLOCKED', first);

    const routing = await resolveRouting(ctx, body.documentType);
    const assigned = adapter.onSubmitted ? await adapter.onSubmitted(ctx, body.documentId) : {};
    // Re-read after onSubmitted: a number allocated at submit is part of the summary and the snapshot.
    const final = assigned.documentNumber ? await adapter.load(ctx, body.documentId, { lock: false }) : doc;
    const summary = { ...final.summary, documentNumber: assigned.documentNumber ?? final.summary.documentNumber };
    const warningCodes = check.warnings.map((w) => w.code);

    const input: repo.InsertItemInput = {
      companyId: ctx.companyId,
      documentType: body.documentType,
      documentId: body.documentId,
      module: adapter.module,
      ...routing,
      createdBy: doc.authorId,
      submittedBy: ctx.actor.userId,
      description: summary.description,
      counterpartyName: summary.counterpartyName,
      documentDate: summary.documentDate,
      amount: summary.amount,
      documentNumber: summary.documentNumber,
      warningCodes,
      ...(await approvals.captureChain(ctx.client, ctx.companyId, { route: routing.route, documentType: body.documentType, amount: summary.amount })),
    };
    const item = existing ? await repo.resubmitItem(ctx.client, ctx.companyId, existing.id, input) : await repo.insertItem(ctx.client, input);
    await appendEvent(ctx, item, 'submitted', existing ? existing.state : null, {
      snapshot: final.snapshot,
      details: {
        route: item.route,
        policy: item.policy,
        policySource: item.policySource,
        routeFallback: item.routeFallback,
        caFirmId: item.caFirmId,
        warnings: warningCodes,
        submissionCount: item.submissionCount,
        ...(item.approvalChain.length > 0 ? { approvalRule: item.approvalRuleName, approvalLevels: item.approvalChain.length } : {}),
      },
    });
    await audit(ctx, AUDIT_ACTIONS.REVIEW_SUBMITTED, item, existing ? existing.state : null);
    return { item: toView(item), created: !existing };
  });
}

// ------------------------------------------------------------------ withdraw

export async function withdraw(ctx: ReviewCtx, itemId: string, body: WithdrawReviewBody): Promise<ReviewItemView> {
  return withReviewErrors(async () => {
    const { item: probe, adapter } = await lockedItem(ctx, itemId);
    await requireAuthorKey(ctx, adapter, 'create', probe.documentId);
    await assertPlanAllows(ctx, adapter);
    const item = await lockItem(ctx, probe);
    assertState(item, ['submitted'], 'withdraw');
    if (item.submittedBy !== ctx.actor.userId) throw new AppError('REVIEW_WITHDRAW_NOT_SUBMITTER');
    if (item.reviewStartedAt !== null) throw new AppError('REVIEW_WITHDRAW_REVIEW_STARTED');
    assertVersion(item, body.expectedVersion);
    await adapter.load(ctx, item.documentId, { lock: true });
    if (adapter.onWithdrawn) await adapter.onWithdrawn(ctx, item.documentId);
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, { state: 'draft', bumpVersion: true });
    await appendEvent(ctx, next, 'withdrawn', item.state);
    await audit(ctx, AUDIT_ACTIONS.REVIEW_WITHDRAWN, next, item.state);
    return toView(next);
  });
}

// ---------------------------------------------------------------------- open

/** Idempotent; sets `review_started_*` once and appends one `review_started` event. No version change. */
export async function open(ctx: ReviewCtx, itemId: string): Promise<ReviewItemView> {
  return withReviewErrors(async () => {
    const { item: probe, adapter } = await lockedItem(ctx, itemId);
    requireKey(ctx, keyOf(adapter, 'approve'));
    const item = await lockItem(ctx, probe);
    await assertReviewer(ctx, item);
    assertNotMaker(ctx, item);
    assertState(item, ['submitted'], 'open');
    if (item.reviewStartedAt !== null) return toView(item);
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, { startReviewBy: ctx.actor.userId });
    await appendEvent(ctx, next, 'review_started', item.state);
    return toView(next);
  });
}

// ------------------------------------------------------------------- approve

export async function approve(ctx: ReviewCtx, itemId: string, body: ApproveReviewBody): Promise<ReviewApproveResponse> {
  return approveOne(ctx, itemId, body, {});
}

/**
 * The one approval path, shared by the single endpoint and bulk approve
 * (T-1004 D2). `skipWarnings` (bulk only, D3) refuses a document whose fresh
 * `validate` returns any warning, BEFORE anything is posted.
 */
export async function approveOne(
  ctx: ReviewCtx,
  itemId: string,
  body: ApproveReviewBody,
  opts: { skipWarnings?: boolean },
): Promise<ReviewApproveResponse> {
  return withReviewErrors(async () => {
    const { item: probe, adapter } = await lockedItem(ctx, itemId);
    requireKey(ctx, keyOf(adapter, 'approve'));
    await assertPlanAllows(ctx, adapter);
    if (body.confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
    const item = await lockItem(ctx, probe);
    await assertReviewer(ctx, item);
    assertNotMaker(ctx, item);
    assertState(item, ['submitted'], 'approve');
    assertVersion(item, body.expectedVersion);
    const step = approvals.pendingStep(item, await managingOf(ctx, item));
    approvals.assertMayGive(item, step, ctx.actor.userId, ctx.approver);

    await adapter.load(ctx, item.documentId, { lock: true });
    const check = await adapter.validate(ctx, item.documentId);
    const first = check.blocking[0];
    if (first) throw blocked('REVIEW_APPROVAL_BLOCKED', first);
    if (opts.skipWarnings && check.warnings.length > 0) {
      throw new AppError('REVIEW_BULK_HAS_WARNINGS', { codes: check.warnings.map((w) => w.code).join(',') });
    }

    // M20: not the last level, so the document stays `submitted` and nothing is posted.
    const giveLevel = step ? { userId: ctx.actor.userId, approvalChain: approvals.stamped(item, step) } : undefined;
    if (step && giveLevel && step.level < item.approvalChain.length) {
      const waiting = await repo.patchItem(ctx.client, ctx.companyId, item.id, { bumpVersion: true, startReviewBy: ctx.actor.userId, giveLevel });
      await appendEvent(ctx, waiting, 'level_approved', item.state, {
        details: { level: step.level, total: item.approvalChain.length, role: step.roleName, warnings: check.warnings.map((w) => w.code) },
      });
      await audit(ctx, AUDIT_ACTIONS.REVIEW_LEVEL_APPROVED, waiting, item.state);
      return { item: toView(waiting), voucher: null };
    }

    // Explicit approve only (HANDOFF §9.4): the one place a reviewed document is posted.
    const result = await adapter.onApproved(ctx, item.documentId, { approvedBy: ctx.actor.userId });
    const after = await adapter.load(ctx, item.documentId, { lock: false });
    const number = result.documentNumber ?? result.voucherNumber ?? after.summary.documentNumber;
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, {
      state: result.voucherId ? 'posted' : 'approved',
      bumpVersion: true,
      decide: true,
      decidedBy: ctx.actor.userId,
      voucherId: result.voucherId ?? null,
      voucherNumber: result.voucherNumber ?? null,
      documentNumber: number,
      description: after.summary.description,
      counterpartyName: after.summary.counterpartyName,
      documentDate: after.summary.documentDate,
      amount: after.summary.amount,
      ...(giveLevel ? { giveLevel } : {}),
    });
    await appendEvent(ctx, next, 'approved', item.state, {
      snapshot: after.snapshot,
      details: { voucherId: next.voucherId, voucherNumber: next.voucherNumber, warnings: check.warnings.map((w) => w.code) },
    });
    await audit(ctx, AUDIT_ACTIONS.REVIEW_APPROVED, next, item.state);
    return { item: toView(next), voucher: next.voucherId ? { id: next.voucherId, number: next.voucherNumber } : null };
  });
}

// -------------------------------------------------------------------- reject

export async function reject(ctx: ReviewCtx, itemId: string, body: RejectReviewBody): Promise<ReviewItemView> {
  return withReviewErrors(async () => {
    const { item: probe, adapter } = await lockedItem(ctx, itemId);
    requireKey(ctx, keyOf(adapter, 'approve'));
    await assertPlanAllows(ctx, adapter);
    const comment = (body.comment ?? '').trim();
    if (comment.length === 0) throw new AppError('REVIEW_COMMENT_REQUIRED');
    const item = await lockItem(ctx, probe);
    await assertReviewer(ctx, item);
    assertNotMaker(ctx, item);
    assertState(item, ['submitted'], 'reject');
    assertVersion(item, body.expectedVersion);

    await adapter.load(ctx, item.documentId, { lock: true });
    if (adapter.onRejected) await adapter.onRejected(ctx, item.documentId);
    const commentId = await repo.insertComment(ctx.client, {
      companyId: ctx.companyId,
      itemId: item.id,
      kind: 'rejection',
      body: comment,
      authorId: ctx.actor.userId,
      viaType: ctx.via.scopeType,
      viaId: ctx.via.scopeId,
    });
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, {
      state: 'returned',
      bumpVersion: true,
      decide: true,
      decidedBy: ctx.actor.userId,
      addSharedComment: true,
    });
    await appendEvent(ctx, next, 'returned', item.state, { commentId });
    await audit(ctx, AUDIT_ACTIONS.REVIEW_RETURNED, next, item.state);
    return toView(next);
  });
}

// ------------------------------------------------------------------- discard

export async function discard(ctx: ReviewCtx, itemId: string, body: DiscardReviewBody): Promise<ReviewItemView> {
  return withReviewErrors(async () => {
    const { item: probe, adapter } = await lockedItem(ctx, itemId);
    await requireAuthorKey(ctx, adapter, 'edit', probe.documentId);
    if (adapter.numbering === 'on_submit') requireKey(ctx, keyOf(adapter, 'delete'));
    await assertPlanAllows(ctx, adapter);
    const item = await lockItem(ctx, probe);
    assertState(item, ['draft', 'returned'], 'discard');
    assertVersion(item, body.expectedVersion);
    await adapter.load(ctx, item.documentId, { lock: true });
    const outcome = await adapter.onDiscarded(ctx, item.documentId, { reason: body.reason?.trim() || null });
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, { state: outcome, bumpVersion: true });
    await appendEvent(ctx, next, outcome, item.state);
    await audit(ctx, outcome === 'voided' ? AUDIT_ACTIONS.REVIEW_VOIDED : AUDIT_ACTIONS.REVIEW_DISCARDED, next, item.state);
    return toView(next);
  });
}

// ------------------------------------------- hooks for the owning modules (D9)

export type ContentEditMode = 'unreviewed' | 'author' | 'reviewer';

/**
 * Called by the owning module's edit route BEFORE it edits a document. Locks
 * (D11) and answers who is editing: `unreviewed` (never submitted), `author`
 * (draft or returned, needs `<module>.edit`) or `reviewer` (a submitted item,
 * needs `<module>.approve`, D6). Everyone else is refused.
 */
export async function beginContentEdit(
  ctx: ReviewCtx,
  documentType: ReviewDocumentType,
  documentId: string,
): Promise<{ mode: ContentEditMode; itemId: string | null }> {
  const adapter = getReviewAdapter(documentType);
  await repo.lockDocument(ctx.client, ctx.companyId, documentType, documentId);
  const item = await repo.findByDocument(ctx.client, ctx.companyId, documentType, documentId, true);
  if (!item) return { mode: 'unreviewed', itemId: null };
  if (!isReviewSide(ctx)) throw new AppError('REVIEW_ADMISSION_NOT_ALLOWED');

  switch (item.state) {
    case 'draft':
    case 'returned':
      await requireAuthorKey(ctx, adapter, 'edit', documentId);
      return { mode: 'author', itemId: item.id };
    case 'submitted': {
      if (!(await isReviewer(ctx, item))) {
        // A caller who could approve elsewhere is told they are not a reviewer here; everyone else just sees a locked document.
        if (ctx.permissions.has(keyOf(adapter, 'approve') as PermissionKey)) throw new AppError('REVIEW_NOT_REVIEWER', { route: item.route });
        throw new AppError('REVIEW_DOCUMENT_LOCKED', { state: item.state });
      }
      requireKey(ctx, keyOf(adapter, 'approve'));
      assertNotMaker(ctx, item);
      return { mode: 'reviewer', itemId: item.id };
    }
    default:
      throw new AppError('REVIEW_DOCUMENT_FINAL', { state: item.state });
  }
}

/**
 * Called by the owning module AFTER it edited the document. Bumps the item
 * version, refreshes the summary columns and appends `reviewer_edited`
 * (before and after snapshots: the client's diff, Q-REV-05 A) or
 * `author_edited` (after only).
 */
export async function recordContentEdit(
  ctx: ReviewCtx,
  documentType: ReviewDocumentType,
  documentId: string,
  edit: { mode: ContentEditMode; before: ReviewSnapshot; after: ReviewSnapshot },
): Promise<void> {
  if (edit.mode === 'unreviewed') return;
  await withReviewErrors(async () => {
    const adapter = getReviewAdapter(documentType);
    const item = await repo.findByDocument(ctx.client, ctx.companyId, documentType, documentId, true);
    if (!item) return;
    const doc = await adapter.load(ctx, documentId, { lock: false });
    const reviewer = edit.mode === 'reviewer';
    // M20: approvals were given to the old content, so a reviewer's change starts the chain again under the rule for the new amount.
    const restartChain = reviewer
      ? await approvals.captureChain(ctx.client, ctx.companyId, { route: item.route, documentType, amount: doc.summary.amount })
      : undefined;
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, {
      bumpVersion: true,
      description: doc.summary.description,
      counterpartyName: doc.summary.counterpartyName,
      documentDate: doc.summary.documentDate,
      amount: doc.summary.amount,
      ...(reviewer ? { startReviewBy: ctx.actor.userId } : {}),
      ...(restartChain ? { restartChain } : {}),
    });
    if (reviewer) {
      await appendEvent(ctx, next, 'reviewer_edited', item.state, { snapshot: edit.after, beforeSnapshot: edit.before });
      await audit(ctx, AUDIT_ACTIONS.REVIEW_REVIEWER_EDITED, next, item.state);
    } else {
      await appendEvent(ctx, next, 'author_edited', item.state, { snapshot: edit.after });
    }
  });
}

/** Called by a module's own void of a posted document: the item becomes `voided` in the same transaction. */
export async function markVoided(ctx: ReviewCtx, documentType: ReviewDocumentType, documentId: string, reason: string): Promise<void> {
  await withReviewErrors(async () => {
    await repo.lockDocument(ctx.client, ctx.companyId, documentType, documentId);
    const item = await repo.findByDocument(ctx.client, ctx.companyId, documentType, documentId, true);
    if (!item || (item.state !== 'posted' && item.state !== 'approved')) return;
    const next = await repo.patchItem(ctx.client, ctx.companyId, item.id, { state: 'voided', bumpVersion: true });
    await appendEvent(ctx, next, 'voided', item.state, { details: { reason } });
    await audit(ctx, AUDIT_ACTIONS.REVIEW_VOIDED, next, item.state);
  });
}

export async function getReviewHead(client: PoolClient, companyId: string, documentType: string, documentId: string): Promise<ReviewHead | null> {
  return (await repo.findHeads(client, companyId, documentType, [documentId])).get(documentId) ?? null;
}

/** One batched lookup for a page of documents (no N+1). */
export async function getReviewHeads(client: PoolClient, companyId: string, documentType: string, documentIds: string[]): Promise<Map<string, ReviewHead>> {
  return repo.findHeads(client, companyId, documentType, documentIds);
}

/** T-1302: document ids of `documentType` whose review item is in `state` (list filter for the owning module). */
export async function getDocumentIdsByState(client: PoolClient, companyId: string, documentType: string, state: string): Promise<string[]> {
  return repo.findDocumentIdsByState(client, companyId, documentType, state);
}

// -------------------------------------------------------------------- gates

/**
 * T-1002 D3 — runs before every DIRECT post of a reviewable document. Practice
 * review with an active managing engagement: only a caller admitted via that
 * firm (the firm is the reviewer). Practice without an engaged firm, or
 * internal: refused for everyone (an approver must submit, someone else
 * approves). `none`: allowed (the route's own key still applies).
 */
export function directPostAllowedBy(
  res: { policy: 'practice' | 'internal' | 'none'; managingFirm: { id: string } | null },
  via: AdmissionVia | null,
): boolean {
  if (res.policy === 'none') return true;
  return res.policy === 'practice' && !!res.managingFirm && via?.scopeType === 'ca_firm' && via.scopeId === res.managingFirm.id;
}

export async function isDirectPostAllowed(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<boolean> {
  return directPostAllowedBy(await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType), ctx.via);
}

export async function assertDirectPostAllowed(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<void> {
  const res = await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType);
  if (directPostAllowedBy(res, ctx.via)) return;
  throw new AppError('REVIEW_SUBMISSION_REQUIRED', { policy: res.policy === 'practice' && res.managingFirm ? 'practice' : 'internal' });
}

/**
 * M20 — a direct post (or an edit of a posted document) never steps around an approval rule, under any review policy and
 * for the managing firm too. Called once the document exists in the request transaction, before or after its posting:
 * a refusal rolls the whole request back. The route is the one a submission would take now.
 */
export async function assertNoApprovalRule(ctx: PolicyCtx, documentType: ReviewDocumentType | string, documentId: string): Promise<void> {
  if (!ctx.via) throw new AppError('REVIEW_ADMISSION_NOT_ALLOWED');
  const rule = await approvalRuleFor(ctx, documentType, async () => {
    // Loading reads by company and id only; no permission or actor takes part.
    const doc = await getReviewAdapter(documentType).load({ ...ctx, via: ctx.via!, actor: { userId: '' }, permissions: new Set() }, documentId, { lock: false });
    return doc.summary.amount;
  });
  if (rule) throw new AppError('APPROVAL_RULE_REQUIRES_REVIEW', { rule });
}

/** The name of the rule a document of this amount falls under today, or null. */
export async function approvalRuleFor(ctx: PolicyCtx, documentType: string, amountOf: () => Promise<string>): Promise<string | null> {
  const { route } = routingFrom(await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType));
  return (await approvals.captureChain(ctx.client, ctx.companyId, { route, documentType, amount: await amountOf() })).approvalRuleName;
}

/**
 * The practice-control gate (T-1002 D4 and D8): while the company's effective
 * policy for the type is practice with an active managing engagement, only a
 * caller admitted via the managing firm passes. Under internal, none, or
 * practice with no engaged firm the existing permission keys decide.
 */
export async function assertPracticeControlled(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<void> {
  if (await isPracticeControlled(ctx, documentType)) throw new AppError('REVIEW_PRACTICE_CONTROLLED');
}

/** The same rule as a question, for a screen that says so before the caller tries. */
export async function isPracticeControlled(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<boolean> {
  const res = await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType);
  if (res.policy !== 'practice' || !res.managingFirm) return false;
  return !(ctx.via?.scopeType === 'ca_firm' && ctx.via.scopeId === res.managingFirm.id);
}

/** T-1002 D4: editing, voiding or reversing a POSTED document. */
export async function assertPostedChangeAllowed(ctx: PolicyCtx, documentType: ReviewDocumentType | string): Promise<void> {
  await assertPracticeControlled(ctx, documentType);
}
