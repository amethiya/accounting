import type { ExpenseStatus, ReviewHeadView } from '@books/shared';

export type ExpenseDisplayStatus = ExpenseStatus | 'pending_review' | 'returned';

/**
 * What an expense is, in one word: its own status, except that a draft in review reads "Pending review" or "Returned"
 * (T-1511 D2). Colour plus the word, never colour alone.
 */
export function expenseDisplayStatus(status: ExpenseStatus, review: Pick<ReviewHeadView, 'state'> | null): ExpenseDisplayStatus {
  if (status === 'draft' && review) {
    if (review.state === 'submitted') return 'pending_review';
    if (review.state === 'returned') return 'returned';
  }
  return status;
}
