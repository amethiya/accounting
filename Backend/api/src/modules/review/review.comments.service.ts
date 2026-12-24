import type { CreateReviewCommentBody, ReviewCommentView } from '@books/shared';

import { emitReviewEvent } from './review.hooks.js';
import { loadVisibleItem, sawInternal, shapeActors } from './review.read.service.js';
import { getReviewAdapter } from './review.registry.js';
import * as repo from './review.repository.js';
import { keyOf, requireKey } from './review.service.js';
import type { ReviewCtx } from './review.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-1003 D3 — one thread per item, replies one level deep. Internal notes are
 * created and read only by callers admitted via a firm; the service is the
 * only guard (a firm user and a client user share one RLS session). Comments
 * are append-only and are not content: counters move, the item version does not.
 */

async function viewsOf(ctx: ReviewCtx, rows: repo.CommentRow[]): Promise<ReviewCommentView[]> {
  const actor = await shapeActors(ctx, rows.map((r) => ({ userId: r.authorId, viaType: r.viaType, viaId: r.viaId })));
  return rows.map((r) => ({
    id: r.id,
    parentId: r.parentId,
    kind: r.kind,
    visibility: r.visibility,
    body: r.body,
    author: actor({ userId: r.authorId, viaType: r.viaType, viaId: r.viaId }),
    at: r.at,
  }));
}

export async function listComments(ctx: ReviewCtx, itemId: string): Promise<ReviewCommentView[]> {
  const item = await loadVisibleItem(ctx, itemId);
  return viewsOf(ctx, await repo.listComments(ctx.client, ctx.companyId, item.id, sawInternal(ctx)));
}

export async function createComment(ctx: ReviewCtx, itemId: string, body: CreateReviewCommentBody): Promise<ReviewCommentView> {
  const item = await loadVisibleItem(ctx, itemId);
  const adapter = getReviewAdapter(item.documentType);
  requireKey(ctx, keyOf(adapter, 'edit'));
  // A discarded or voided item is immutable (BKR01); a thread on it would only move a counter.
  if (item.state === 'discarded' || item.state === 'voided') throw new AppError('REVIEW_STATE_INVALID', { state: item.state, action: 'comment' });
  if (body.visibility === 'internal' && !sawInternal(ctx)) throw new AppError('REVIEW_COMMENT_INTERNAL_NOT_ALLOWED');

  if (body.parentId) {
    const parent = await repo.findComment(ctx.client, ctx.companyId, item.id, body.parentId);
    // Same item, top-level, and one the caller can see; a reply to an internal note stays internal.
    const invalid =
      !parent ||
      parent.parentId !== null ||
      (parent.visibility === 'internal' && (!sawInternal(ctx) || body.visibility !== 'internal'));
    if (invalid) throw new AppError('REVIEW_COMMENT_PARENT_INVALID');
  }

  const created = await repo.insertUserComment(ctx.client, {
    companyId: ctx.companyId,
    itemId: item.id,
    parentId: body.parentId ?? null,
    visibility: body.visibility,
    body: body.body,
    authorId: ctx.actor.userId,
    viaType: ctx.via.scopeType,
    viaId: ctx.via.scopeId,
  });
  await repo.bumpCommentCount(ctx.client, ctx.companyId, item.id, body.visibility);

  // Never the comment text (D13 of T-1001).
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.REVIEW_COMMENTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'review_item',
      entityId: item.id,
      summary: { documentType: item.documentType, visibility: body.visibility },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
  emitReviewEvent(ctx.client, {
    kind: 'commented',
    visibility: body.visibility,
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
  const [view] = await viewsOf(ctx, [created]);
  return view!;
}
