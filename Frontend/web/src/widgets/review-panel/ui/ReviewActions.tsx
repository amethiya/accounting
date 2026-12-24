import type { ReviewStatusView } from '@books/shared';

import { useInvalidateReview } from '../../../entities/review-item/index.js';
import { DiscardReviewedAction } from '../../../features/discard-reviewed-document/index.js';
import { SubmitForReviewAction } from '../../../features/submit-for-review/index.js';
import { WithdrawSubmissionAction } from '../../../features/withdraw-submission/index.js';

export interface ReviewActionsProps {
  status: ReviewStatusView;
  documentType: string;
  documentId: string;
  /** The document's current version (what a submission pins). */
  documentVersion: number;
  /** Something changed (submitted, withdrawn, discarded) or the server says we are out of date: reload the page's data. */
  onChanged: () => void;
  onSubmitted?: ((reviewer: string) => void) | undefined;
  onDiscarded?: (() => void) | undefined;
}

/** The author's review actions, exactly as the server offers them (T-1005 D1): submit, withdraw, discard. */
export function ReviewActions({ status, documentType, documentId, documentVersion, onChanged, onSubmitted, onDiscarded }: ReviewActionsProps) {
  const invalidate = useInvalidateReview();
  const stale = () => {
    void invalidate();
    onChanged();
  };
  return (
    <>
      <WithdrawSubmissionAction status={status} onWithdrawn={onChanged} onStale={stale} />
      <DiscardReviewedAction status={status} onDiscarded={onDiscarded ?? onChanged} onStale={stale} />
      <SubmitForReviewAction
        status={status}
        documentType={documentType}
        documentId={documentId}
        documentVersion={documentVersion}
        onSubmitted={(reviewer) => {
          onSubmitted?.(reviewer);
          onChanged();
        }}
        onStale={stale}
      />
    </>
  );
}
