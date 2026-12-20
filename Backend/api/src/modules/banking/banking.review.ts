import { findReviewDocumentType, type BankingDocType } from '@books/shared';

import { bankingReviewAdapter } from './banking.review-adapter.js';
import type { BankingCtx } from './banking.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1605 D5: the composition between the banking routes and the review engine (the `expenses.review.ts` pattern).
 * The controllers switch to these functions; the rules stay in the engine and in the T-1603/T-1604 service, which
 * holds no review decisions.
 */
const underReview = (docType: BankingDocType): boolean => findReviewDocumentType(docType)?.available === true;

/** A document that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx: BankingCtx, docType: BankingDocType, id: string): Promise<void> {
  if (!underReview(docType)) return;
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, docType, id)) throw new AppError('REVIEW_USE_REVIEW_ACTION');
}

/**
 * Edit a draft. With a review item the engine decides who may edit (author in draft/returned, reviewer in submitted)
 * and the edit is recorded with before/after snapshots. `write` is the T-1603/T-1604 service call.
 */
export async function editDraft(ctx: BankingCtx, docType: BankingDocType, id: string, write: () => Promise<void>): Promise<void> {
  if (!underReview(docType)) return write();
  const edit = await reviewService.beginContentEdit(ctx, docType, id);
  if (edit.mode === 'unreviewed') return write();
  const adapter = bankingReviewAdapter(docType);
  const before = await adapter.load(ctx, id, { lock: false });
  await write();
  const after = await adapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, docType, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
}
