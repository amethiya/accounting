import { findReviewDocumentType } from '@books/shared';

import * as core from './expenses.documents.service.js';
import { expenseReviewAdapter } from './expenses.review-adapter.js';
import type { ExpensesCtx } from './expenses.types.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1504 D6: the composition between the expense routes and the review engine (the `purchase.review.ts`
 * pattern). The controller switches to these functions; the rules stay in the engine and in the T-1503
 * service, which holds no review decisions.
 */
const TYPE = 'expense' as const;

const underReview = (): boolean => findReviewDocumentType(TYPE)?.available === true;

/** An expense that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export async function assertNotUnderReview(ctx: ExpensesCtx, id: string): Promise<void> {
  if (!underReview()) return;
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, TYPE, id)) throw new AppError('REVIEW_USE_REVIEW_ACTION');
}

/** Edit a draft; with a review item the engine decides who may edit and the edit is recorded with a diff. */
export async function updateDraft(ctx: ExpensesCtx, id: string, body: core.ExpenseSaveBody, expectedVersion: number): Promise<void> {
  if (!underReview()) return core.updateDraft(ctx, id, body, expectedVersion);
  const edit = await reviewService.beginContentEdit(ctx, TYPE, id);
  if (edit.mode === 'unreviewed') return core.updateDraft(ctx, id, body, expectedVersion);
  const before = await expenseReviewAdapter.load(ctx, id, { lock: false });
  await core.updateDraft(ctx, id, body, expectedVersion);
  const after = await expenseReviewAdapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, TYPE, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
}
