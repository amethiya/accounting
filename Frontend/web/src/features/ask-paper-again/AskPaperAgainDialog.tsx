import { PORTAL_REASON_MAX } from '@books/shared';
import { useEffect, useState } from 'react';

import { useMarkPapers } from './useMarkPapers.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Textarea, toast } from '../../shared/ui/index.js';

export interface AskPaperAgainDialogProps {
  /** Null keeps it closed. */
  papers: readonly PaperItem[] | null;
  onClose: () => void;
  onDone?: (() => void) | undefined;
}

const REASONS = ['blurred', 'pages', 'wrongMonth', 'password'] as const;

/** Asks the customer to send papers again, with a reason they will see. Common reasons are one click. */
export function AskPaperAgainDialog({ papers, onClose, onDone }: AskPaperAgainDialogProps) {
  const { t } = useAppTranslation(['portal', 'common']);
  const [reason, setReason] = useState('');
  const [short, setShort] = useState(false);
  const mark = useMarkPapers();
  const { reset } = mark;
  const open = papers !== null;
  useEffect(() => {
    if (!open) return;
    setReason('');
    setShort(false);
    reset();
  }, [open, reset]);

  async function submit() {
    if (!papers) return;
    const text = reason.trim();
    setShort(text.length < 3);
    if (text.length < 3) return;
    try {
      await mark.mutateAsync({ papers, mark: { status: 'resend', reason: text } });
    } catch {
      return; // Shown in the dialog.
    }
    toast({ tone: 'success', title: t('portal:again.done', { count: papers.length }) });
    onDone?.();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !mark.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('portal:again.title')}</DialogTitle>
          <DialogDescription>{t('portal:again.description', { count: papers?.length ?? 1 })}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {REASONS.map((key) => (
              <Button key={key} type="button" size="sm" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-left" onClick={() => setReason(t(`portal:again.reason.${key}`))}>
                {t(`portal:again.reason.${key}`)}
              </Button>
            ))}
          </div>
          <FormField label={t('portal:again.reasonLabel')} required {...(short ? { error: t('portal:again.reasonMissing') } : {})}>
            <Textarea rows={3} maxLength={PORTAL_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormField>
          {mark.isError ? <Alert tone="danger" title={translateApiError(mark.error)} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={mark.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={mark.isPending} onClick={() => void submit()}>
            {t('portal:again.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
