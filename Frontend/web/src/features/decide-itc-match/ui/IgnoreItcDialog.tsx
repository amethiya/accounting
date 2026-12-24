import { ITC_IGNORE_REASONS } from '@books/shared';
import type { ItcIgnoreReason, ItcMatchRow } from '@books/shared';
import { useEffect, useState } from 'react';

import { useSetItcDecision } from '../../../entities/gst/index.js';
import { enumLabel, translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  Textarea,
} from '../../../shared/ui/index.js';

export interface IgnoreItcDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: ItcMatchRow;
}

/** Ignore a portal-only entry with a reason and an optional note (T-1913 D6). */
export function IgnoreItcDialog({ open, onOpenChange, row }: IgnoreItcDialogProps) {
  const { t } = useGstTranslation();
  const decide = useSetItcDecision();
  const [reason, setReason] = useState<ItcIgnoreReason>('not_our_purchase');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('not_our_purchase');
      setNote('');
      setError(null);
    }
  }, [open]);

  async function submit() {
    setError(null);
    try {
      await decide.mutateAsync({ rowKey: row.key, body: { action: 'ignore', reason, ...(note.trim() ? { note: note.trim() } : {}) } });
      onOpenChange(false);
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('gst:itc.ignore.title')}</DialogTitle>
          <DialogDescription>{t('gst:itc.ignore.description', { number: row.portal?.docNumber ?? '' })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="itc-ignore-reason">{t('gst:itc.ignore.reason')}</Label>
            <Select
              id="itc-ignore-reason"
              aria-label={t('gst:itc.ignore.reason')}
              value={reason}
              onValueChange={(v) => setReason(v as ItcIgnoreReason)}
              options={ITC_IGNORE_REASONS.map((r) => ({ value: r, label: enumLabel(t, 'itcIgnoreReason', r) }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="itc-ignore-note">{t('gst:itc.ignore.note')}</Label>
            <Textarea id="itc-ignore-note" value={note} maxLength={300} rows={3} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('gst:itc.ignore.cancel')}
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={decide.isPending}>
            {t('gst:itc.ignore.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
