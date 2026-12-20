import { findReviewDocumentType, type ReviewDocumentType } from '@books/shared';

import * as core from './sales.documents.service.js';
import './sales.orders.review.js';
import { salesReviewAdapterOf } from './sales.review-adapter.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1303 D6: the composition between the sales document routes and the review engine (the
 * `accounting.review.ts` pattern). The shared controller switches to these functions for EVERY
 * sales type; a type whose review adapter is not available yet (T-1304 and T-1305 register theirs)
 * behaves as before. The rules live in the engine and in the T-1302 services, which stay free of
 * review decisions.
 */

const underReview = (spec: SalesTypeSpec): boolean => findReviewDocumentType(spec.reviewType)?.available === true;

/** A document that has a review item is approved, issued or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx: SalesCtx, spec: SalesTypeSpec, id: string): Promise<void> {
  if (!underReview(spec)) return;
  const head = await reviewService.getReviewHead(ctx.client, ctx.companyId, spec.reviewType, id);
  if (head) throw new AppError('REVIEW_USE_REVIEW_ACTION');
}

/**
 * Edit a DRAFT. Without a review item (never submitted) this is the T-1302 behaviour. With one, the
 * engine decides who may edit in which state (author in draft/returned, reviewer in submitted) and
 * the edit is recorded with before and after snapshots. Saving re-resolves the customer from the
 * master, so a reviewer edit that changes the customer refreshes the customer snapshot.
 */
export async function updateDraft(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: core.SalesBody, expectedVersion: number): Promise<void> {
  const adapter = underReview(spec) ? salesReviewAdapterOf(spec.docType) : undefined;
  if (!adapter) return core.updateDraft(ctx, spec, id, body, expectedVersion);
  const type = spec.reviewType as ReviewDocumentType;
  const edit = await reviewService.beginContentEdit(ctx, type, id);
  if (edit.mode === 'unreviewed') return core.updateDraft(ctx, spec, id, body, expectedVersion);
  const before = await adapter.load(ctx, id, { lock: false });
  await core.updateDraft(ctx, spec, id, body, expectedVersion);
  const after = await adapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, type, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
}
