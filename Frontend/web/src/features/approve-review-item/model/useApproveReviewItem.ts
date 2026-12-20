import type { ApproveReviewBody, ReviewApproveResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useReviewCompany } from '../../../entities/review-item/index.js';
import { approveReviewItem } from '../../../shared/api/review.js';

/**
 * Approves one review item (`POST /review/items/:id/approve`), posting it to the client's books.
 * Under a `ReviewCompanyProvider` the call carries that client's `X-Company-Id` (T-1102 D2).
 * The caller sends `expectedVersion` and `confirmed: true`; the server refuses an approval
 * without the explicit confirmation (HANDOFF section 9.4).
 */
export function useApproveReviewItem() {
  const { companyId } = useReviewCompany();
  return useMutation<ReviewApproveResponse, unknown, { id: string; body: ApproveReviewBody }>({
    mutationFn: ({ id, body }) => approveReviewItem(id, body, companyId),
  });
}
