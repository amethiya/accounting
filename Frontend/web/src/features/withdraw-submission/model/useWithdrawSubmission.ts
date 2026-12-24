import type { ReviewItemResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateReview } from '../../../entities/review-item/index.js';
import { withdrawSubmission } from '../../../shared/api/review.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';

/** Takes a submission back before the reviewer starts (`POST /review/items/:id/withdraw`). */
export function useWithdrawSubmission() {
  const invalidateReview = useInvalidateReview();
  const invalidateAccounting = useInvalidateAccounting();
  return useMutation<ReviewItemResponse, unknown, { id: string; expectedVersion: number }>({
    mutationFn: ({ id, expectedVersion }) => withdrawSubmission(id, { expectedVersion }),
    onSuccess: () => {
      void invalidateReview();
      void invalidateAccounting();
    },
  });
}
