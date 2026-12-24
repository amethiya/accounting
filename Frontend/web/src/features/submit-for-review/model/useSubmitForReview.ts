import type { ReviewItemResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateReview } from '../../../entities/review-item/index.js';
import { submitForReview } from '../../../shared/api/review.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';

export interface SubmitForReviewInput {
  documentType: string;
  documentId: string;
  /** The version of the document being submitted: the server refuses it if the document moved on. */
  documentVersion: number;
}

/** Submits a saved document for review (`POST /review/submissions`). Invalidates the review reads and the books. */
export function useSubmitForReview() {
  const invalidateReview = useInvalidateReview();
  const invalidateAccounting = useInvalidateAccounting();
  return useMutation<ReviewItemResponse, unknown, SubmitForReviewInput>({
    mutationFn: (input) => submitForReview(input),
    onSuccess: () => {
      void invalidateReview();
      void invalidateAccounting();
    },
  });
}
