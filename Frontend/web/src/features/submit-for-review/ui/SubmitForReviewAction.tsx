import type { ReviewStatusView } from '@books/shared';
import { Send } from 'lucide-react';
import { useState } from 'react';

import { SubmitForReviewDialog } from './SubmitForReviewDialog.js';
import { isReviewConflict, useReviewerName } from '../../../entities/review-item/index.js';
import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';
import { useSubmitForReview } from '../model/useSubmitForReview.js';

export interface SubmitForReviewActionProps {
  status: ReviewStatusView;
  documentType: string;
  documentId: string;
  documentVersion: number;
  onSubmitted: (reviewer: string) => void;
  /** The server says the document moved on: the page reloads it. */
  onStale: () => void;
}

/** "Submit for review" (or "Resubmit" on a returned document), shown only when the server says the caller may (`canSubmit`). */
export function SubmitForReviewAction({ status, documentType, documentId, documentVersion, onSubmitted, onStale }: SubmitForReviewActionProps) {
  const { t } = useReviewTranslation();
  const [open, setOpen] = useState(false);
  const mutation = useSubmitForReview();
  const reviewer = useReviewerName().ofStatus(status);
  if (!status.capabilities.canSubmit) return null;
  const resubmit = status.item?.state === 'returned';

  async function confirm() {
    try {
      const response = await mutation.mutateAsync({ documentType, documentId, documentVersion });
      // A document numbered on submit (an invoice) names its number in the toast (T-1311).
      const number = response.item.documentNumber;
      toast({ tone: 'success', title: number ? t('review:submit.doneNumbered', { reviewer, number }) : t('review:submit.done', { reviewer }) });
      onSubmitted(reviewer);
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('review:conflict') : translateApiError(error) });
      onStale();
      throw error;
    }
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Send aria-hidden="true" className="h-4 w-4" />
        {resubmit ? t('review:action.resubmit') : t('review:action.submit')}
      </Button>
      <SubmitForReviewDialog open={open} onOpenChange={setOpen} reviewer={reviewer} onConfirm={confirm} />
    </>
  );
}
