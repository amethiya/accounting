import type { ReviewItemResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateReview } from '../../../entities/review-item/index.js';
import { discardReviewedDocument } from '../../../shared/api/review.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';

/** Gives up a returned document (`POST /review/items/:id/discard`); the reason is optional. */
export function useDiscardReviewedDocument() {
  const invalidateReview = useInvalidateReview();
  const invalidateAccounting = useInvalidateAccounting();
  return useMutation<ReviewItemResponse, unknown, { id: string; expectedVersion: number; reason?: string }>({
    mutationFn: ({ id, expectedVersion, reason }) => discardReviewedDocument(id, { expectedVersion, ...(reason ? { reason } : {}) }),
    onSuccess: () => {
      void invalidateReview();
      void invalidateAccounting();
    },
  });
}
