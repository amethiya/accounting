import type { ReviewStatusView } from '@books/shared';
import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

import { isReviewConflict } from '../../../entities/review-item/index.js';
import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, Label, Textarea, toast } from '../../../shared/ui/index.js';
import { useDiscardReviewedDocument } from '../model/useDiscardReviewedDocument.js';

const REASON_MAX = 500;

export interface DiscardReviewedActionProps {
  status: ReviewStatusView;
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard" on a returned document (`canDiscard`): an AlertDialog with an optional reason (T-1005 D5). */
export function DiscardReviewedAction({ status, onDiscarded, onStale }: DiscardReviewedActionProps) {
  const { t } = useReviewTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const fieldId = useId();
  const mutation = useDiscardReviewedDocument();
  const item = status.item;
  if (!status.capabilities.canDiscard || !item) return null;

  async function confirm() {
    if (!item) return;
    try {
      await mutation.mutateAsync({ id: item.id, expectedVersion: item.version, reason: reason.trim() });
      toast({ tone: 'success', title: t('review:discard.done') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('review:conflict') : translateApiError(error) });
      onStale();
      throw error;
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setReason('');
          setOpen(true);
        }}
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        {t('review:action.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('review:discard.title')}
        description={
          <span className="flex flex-col gap-3">
            <span>{t('review:discard.body')}</span>
            <span className="flex flex-col gap-1.5">
              <Label htmlFor={fieldId}>{t('review:discard.reason')}</Label>
              <Textarea id={fieldId} value={reason} maxLength={REASON_MAX} rows={3} onChange={(e) => setReason(e.target.value)} />
            </span>
          </span>
        }
        confirmLabel={t('review:discard.confirm')}
        onConfirm={confirm}
      />
    </>
  );
}
