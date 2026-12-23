import type { BillingInvoiceView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { BILLING_KEY } from '../../entities/billing/index.js';
import { markBillPaid, voidBill } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Textarea, toast } from '../../shared/ui/index.js';

/** "Mark as paid" and "Cancel bill" for an open bill; nothing for any other. */
export function BillActions({ bill }: { bill: BillingInvoiceView }) {
  const { t } = useAppTranslation('plans');
  const allowed = usePermission('plans.approve');
  const [dialog, setDialog] = useState<'pay' | 'void' | null>(null);
  if (!allowed || bill.status !== 'open') return null;
  return (
    <span className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => setDialog('pay')}>
        {t('bills.markPaid')}
      </Button>
      <Button size="sm" variant="outline" onClick={() => setDialog('void')}>
        {t('bills.cancelBill')}
      </Button>
      {dialog ? <SettleDialog bill={bill} mode={dialog} onClose={() => setDialog(null)} /> : null}
    </span>
  );
}

function SettleDialog({ bill, mode, onClose }: { bill: BillingInvoiceView; mode: 'pay' | 'void'; onClose: () => void }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const queryClient = useQueryClient();
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const paying = mode === 'pay';
  const noteOk = note.trim().length >= (paying ? 1 : 3);
  const save = useMutation({
    mutationFn: () => (paying ? markBillPaid(bill.id, { paidOn, reference: note.trim() }) : voidBill(bill.id, note.trim())),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
      toast({ tone: 'success', title: t(paying ? 'plans:bills.paid' : 'plans:bills.cancelled') });
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(paying ? 'plans:bills.markPaidTitle' : 'plans:bills.cancelTitle', { number: bill.number })}</DialogTitle>
          <DialogDescription>{t(paying ? 'plans:bills.markPaidHint' : 'plans:bills.cancelHint')}</DialogDescription>
        </DialogHeader>
        {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        {paying ? (
          <>
            <FormField label={t('plans:bills.paidOnLabel')} required {...(tried && paidOn === '' ? { error: t('plans:bills.dateError') } : {})}>
              <Input type="date" min={bill.issuedOn} max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </FormField>
            <FormField label={t('plans:bills.referenceLabel')} required hint={t('plans:bills.referenceHint')} {...(tried && !noteOk ? { error: t('plans:bills.referenceError') } : {})}>
              <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </FormField>
          </>
        ) : (
          <FormField label={t('plans:bills.reasonLabel')} required {...(tried && !noteOk ? { error: t('plans:bills.reasonError') } : {})}>
            <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common:actions.close')}
          </Button>
          <Button
            variant={paying ? 'primary' : 'danger'}
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (noteOk && (!paying || paidOn !== '')) save.mutate();
            }}
          >
            {t(paying ? 'plans:bills.markPaid' : 'plans:bills.cancelBill')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
