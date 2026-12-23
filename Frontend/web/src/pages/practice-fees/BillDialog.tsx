import type { BillFirmFeesResponse, FirmFeeListResponse } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { billFirmFees, firmFeeKeys } from '../../shared/api/firm-fees.js';
import { translateApiError, useFirmFeesTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, RadioCards } from '../../shared/ui/index.js';

export interface BillDialogProps {
  firmId: string;
  board: FirmFeeListResponse;
  monthLabel: string;
  onClose: () => void;
  onDone: (result: BillFirmFeesResponse) => void;
}

/** The one press that bills everyone waiting: says who, how much and from which company, then does it. */
export function BillDialog({ firmId, board, monthLabel, onClose, onDone }: BillDialogProps) {
  const { t } = useFirmFeesTranslation();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'draft' | 'post'>('draft');
  const [progress, setProgress] = useState(0);
  // Fixed when the dialog opens: the list behind it refreshes while the invoices are being made.
  const [ids] = useState(board.toBillIds);
  const [amount] = useState(board.summary.toBill.amount);
  const settings = board.settings!;

  const run = useMutation({
    mutationFn: () => billFirmFees(settings.company.id, { firmId, month: board.month, companyIds: ids, post: mode === 'post' }, setProgress),
    onSuccess: onDone,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: firmFeeKeys.firm(firmId) }),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('firmFees:bill.title', { count: ids.length, month: monthLabel })}</DialogTitle>
          <DialogDescription>{t('firmFees:bill.body', { amount: formatMoney(amount), company: settings.company.name, service: settings.item.name })}</DialogDescription>
        </DialogHeader>
        {run.error ? <Alert tone="danger" title={translateApiError(run.error)} description={progress > 0 ? t('firmFees:bill.partly', { done: progress, count: ids.length }) : undefined} /> : null}
        <RadioCards
          aria-label={t('firmFees:bill.how')}
          value={mode}
          columns={1}
          onValueChange={(value) => setMode(value === 'post' ? 'post' : 'draft')}
          options={(['draft', 'post'] as const).map((value) => ({ value, label: t(`firmFees:bill.${value}`), description: t(`firmFees:bill.${value}Hint`), disabled: run.isPending }))}
        />
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={run.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? t('firmFees:bill.progress', { done: progress, count: ids.length }) : t('firmFees:bill.confirm', { count: ids.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
