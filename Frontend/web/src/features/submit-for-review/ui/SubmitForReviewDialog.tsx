import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { ConfirmDialog } from '../../../shared/ui/index.js';

export interface SubmitForReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The reviewer as a phrase: the firm's name or "your approvers". */
  reviewer: string;
  /** Submits. Handle failures inside (banner or toast); resolving closes the dialog, throwing keeps it open. */
  onConfirm: () => Promise<void>;
}

/** The one confirmation before a document is handed to its reviewer (T-1005 D5). */
export function SubmitForReviewDialog({ open, onOpenChange, reviewer, onConfirm }: SubmitForReviewDialogProps) {
  const { t } = useReviewTranslation();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('review:submit.title', { reviewer })}
      description={t('review:submit.body')}
      confirmLabel={t('review:submit.confirm')}
      onConfirm={onConfirm}
    />
  );
}
