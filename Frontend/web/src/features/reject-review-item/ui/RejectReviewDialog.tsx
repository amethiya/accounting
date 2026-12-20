import { REVIEW_COMMENT_MAX } from '@books/shared';
import { useEffect, useId, useState } from 'react';

import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from '../../../shared/ui/index.js';

export interface RejectReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Returns the item with the trimmed comment. Resolve to close; throw to keep the dialog open with the reason shown. */
  onSubmit: (comment: string) => Promise<void>;
}

/**
 * Returns a document to its author. The comment is required (the button stays off without one),
 * visible to the client, and capped at 2,000 characters with a counter. Enter sends it (Shift+Enter
 * adds a line), so the whole return can be done from the keyboard (T-1102 D6, D7).
 */
export function RejectReviewDialog({ open, onOpenChange, onSubmit }: RejectReviewDialogProps) {
  const { t } = useReviewTranslation();
  const fieldId = useId();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setComment('');
      setError(null);
    }
  }, [open]);

  const trimmed = comment.trim();

  async function submit() {
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      onOpenChange(false);
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('review:reject.title')}</DialogTitle>
          <DialogDescription>{t('review:reject.body')}</DialogDescription>
        </DialogHeader>
        {error ? <Alert tone="danger" title={error} /> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={fieldId}>{t('review:reject.commentLabel')}</Label>
          <Textarea
            id={fieldId}
            value={comment}
            rows={4}
            maxLength={REVIEW_COMMENT_MAX}
            aria-required="true"
            autoFocus
            placeholder={t('review:reject.placeholder')}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <div className="flex items-center justify-between gap-2 text-xs text-text-subtle">
            <span>{t('review:reject.hint')}</span>
            <span className="tabular-nums">{t('review:comments.counter', { used: comment.length, max: REVIEW_COMMENT_MAX })}</span>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" variant="danger" loading={busy} disabled={!trimmed} onClick={() => void submit()}>
            {t('review:reject.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
