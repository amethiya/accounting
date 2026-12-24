import type { PurchaseDocStatus, ReviewHeadView } from '@books/shared';

export type PurchaseDisplayStatus = PurchaseDocStatus | 'pending_review' | 'returned';

/**
 * What a document is, in one word: its own status, except that a draft in review reads "Pending review" or
 * "Returned" (T-1411 D2). Colour plus the word, never colour alone.
 */
export function purchaseDisplayStatus(status: PurchaseDocStatus, review: Pick<ReviewHeadView, 'state'> | null): PurchaseDisplayStatus {
  if (status === 'draft' && review) {
    if (review.state === 'submitted') return 'pending_review';
    if (review.state === 'returned') return 'returned';
  }
  return status;
}
