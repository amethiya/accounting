import { findReviewDocumentType, type ReviewDocumentType } from '@books/shared';

import * as core from './purchase.documents.service.js';
import { purchaseReviewAdapterOf } from './purchase.review-adapter.js';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1403 D6: the composition between the purchase document routes and the review engine (the
 * `sales.review.ts` pattern). The shared controller switches to these functions for EVERY purchase
 * type; a type whose review adapter is not available yet behaves as before. The rules live in the
 * engine and in the T-1402 services, which stay free of review decisions.
 */

const underReview = (spec: PurchaseTypeSpec): boolean => findReviewDocumentType(spec.reviewType)?.available === true;

/** A document that has a review item is approved, issued or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string): Promise<void> {
  if (!underReview(spec)) return;
  const head = await reviewService.getReviewHead(ctx.client, ctx.companyId, spec.reviewType, id);
  if (head) throw new AppError('REVIEW_USE_REVIEW_ACTION');
}

/**
 * Edit a DRAFT. Without a review item (never submitted) this is the T-1402 behaviour. With one, the
 * engine decides who may edit in which state (author in draft/returned, reviewer in submitted) and
 * the edit is recorded with before and after snapshots. Saving re-resolves the supplier from the
 * master, so a reviewer edit that changes the supplier refreshes the supplier snapshot.
 */
export async function updateDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, body: core.PurchaseBody, expectedVersion: number): Promise<void> {
  const adapter = underReview(spec) ? purchaseReviewAdapterOf(spec.docType) : undefined;
  if (!adapter) return core.updateDraft(ctx, spec, id, body, expectedVersion);
  const type = spec.reviewType as ReviewDocumentType;
  const edit = await reviewService.beginContentEdit(ctx, type, id);
  if (edit.mode === 'unreviewed') return core.updateDraft(ctx, spec, id, body, expectedVersion);
  const before = await adapter.load(ctx, id, { lock: false });
  await core.updateDraft(ctx, spec, id, body, expectedVersion);
  const after = await adapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, type, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
}
