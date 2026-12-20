import type { ReviewStatusView } from '@books/shared';
import { Undo2 } from 'lucide-react';

import { isReviewConflict } from '../../../entities/review-item/index.js';
import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';
import { useWithdrawSubmission } from '../model/useWithdrawSubmission.js';

export interface WithdrawSubmissionActionProps {
  status: ReviewStatusView;
  onWithdrawn: () => void;
  /** The item moved on (a reviewer started, or another tab acted): the page reloads it. */
  onStale: () => void;
}

/** "Withdraw", offered only while the server says so (`canWithdraw`). No dialog: it is reversible, the author can submit again (T-1005 D5). */
export function WithdrawSubmissionAction({ status, onWithdrawn, onStale }: WithdrawSubmissionActionProps) {
  const { t } = useReviewTranslation();
  const mutation = useWithdrawSubmission();
  const item = status.item;
  if (!status.capabilities.canWithdraw || !item) return null;

  async function withdraw() {
    if (!item) return;
    try {
      await mutation.mutateAsync({ id: item.id, expectedVersion: item.version });
      toast({ tone: 'success', title: t('review:withdraw.done') });
      onWithdrawn();
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('review:conflict') : translateApiError(error) });
      onStale();
    }
  }

  return (
    <Button type="button" variant="outline" loading={mutation.isPending} onClick={() => void withdraw()}>
      <Undo2 aria-hidden="true" className="h-4 w-4" />
      {t('review:action.withdraw')}
    </Button>
  );
}
