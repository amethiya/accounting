import type { RejectReviewBody, ReviewItemResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useReviewCompany } from '../../../entities/review-item/index.js';
import { rejectReviewItem } from '../../../shared/api/review.js';

/** Returns one review item to its author with a comment (`POST /review/items/:id/reject`), for the client in scope (T-1102 D2). */
export function useRejectReviewItem() {
  const { companyId } = useReviewCompany();
  return useMutation<ReviewItemResponse, unknown, { id: string; body: RejectReviewBody }>({
    mutationFn: ({ id, body }) => rejectReviewItem(id, body, companyId),
  });
}
