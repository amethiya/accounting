import type { VoucherDetailView, VoucherWriteView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { reverseVoucher } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import {
  Alert,
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';

export interface ReverseVoucherActionProps {
  voucher: VoucherDetailView;
  /** Called with the new reversal journal. */
  onReversed: (reversal: VoucherWriteView) => void;
}

/**
 * "Reverse" (`accounting.delete`): posts a new journal that mirrors the voucher on a date
 * (default today) with a narration. The original stays; the two link to each other. The
 * `Idempotency-Key` is minted when the dialog opens and reused for each retry of the same
 * request, so a double click makes one reversal.
 */
export function ReverseVoucherAction({ voucher, onReversed }: ReverseVoucherActionProps) {
  const { t } = useAccountingTranslation();
  const invalidate = useInvalidateAccounting();
  const dateId = useId();
  const narrationId = useId();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayIso());
  const [narration, setNarration] = useState('');
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newIdempotencyKey());
  const lastBody = useRef('');

  useEffect(() => {
    if (open) {
      setDate(todayIso());
      setNarration('');
      setError(null);
      key.current = newIdempotencyKey();
      lastBody.current = '';
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: (body: { expectedVersion: number; date: string; narration?: string }) => {
      const fingerprint = JSON.stringify(body);
      if (fingerprint !== lastBody.current) {
        key.current = newIdempotencyKey();
        lastBody.current = fingerprint;
      }
      return reverseVoucher(voucher.id, body, key.current);
    },
  });

  async function submit() {
    if (!isIsoDate(date) || mutation.isPending) return;
    setError(null);
    try {
      const trimmed = narration.trim();
      const result = await mutation.mutateAsync({
        expectedVersion: voucher.version,
        date,
        ...(trimmed ? { narration: trimmed } : {}),
      });
      void invalidate();
      toast({ tone: 'success', title: t('accounting:reverse.toast') });
      setOpen(false);
      onReversed(result);
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Can permission="accounting.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('accounting:viewer.action.reverse')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !mutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('accounting:reverse.title')}</DialogTitle>
            <DialogDescription>{t('accounting:reverse.body')}</DialogDescription>
          </DialogHeader>
          {error ? <Alert tone="danger" title={error} /> : null}
          <ul className="flex list-disc flex-col gap-1 rounded-md bg-warning-subtle py-3 pl-8 pr-4 text-sm text-text" aria-label={t('accounting:reverse.consequences')}>
            <li>{isIsoDate(date) ? t('accounting:reverse.consequence1', { date: formatDate(date) }) : t('accounting:reverse.consequence1Undated')}</li>
            <li>{t('accounting:reverse.consequence2')}</li>
          </ul>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={dateId}>{t('accounting:reverse.date')}</Label>
            <Input id={dateId} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-required="true" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={narrationId}>{t('accounting:reverse.narration')}</Label>
            <Textarea id={narrationId} rows={2} maxLength={1000} value={narration} onChange={(e) => setNarration(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => setOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" variant="danger" loading={mutation.isPending} disabled={!isIsoDate(date)} onClick={() => void submit()}>
              {t('accounting:reverse.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
