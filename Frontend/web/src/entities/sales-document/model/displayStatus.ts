import type { ReviewHeadView, SalesDocStatus } from '@books/shared';

export type SalesDisplayStatus = SalesDocStatus | 'pending_review' | 'returned';

/**
 * What a document is, in one word: its own status, except that a draft in review reads "Pending review" or
 * "Returned" (T-1311 D2). Colour plus the word, never colour alone.
 */
export function displayStatus(status: SalesDocStatus, review: Pick<ReviewHeadView, 'state'> | null): SalesDisplayStatus {
  if (status === 'draft' && review) {
    if (review.state === 'submitted') return 'pending_review';
    if (review.state === 'returned') return 'returned';
  }
  return status;
}
