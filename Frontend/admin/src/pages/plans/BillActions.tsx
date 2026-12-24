import type { BillingInvoiceView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { BILLING_KEY } from '../../entities/billing/index.js';
import { markBillPaid, voidBill } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Button, FormDialog, toast } from '../../shared/ui/index.js';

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
      {dialog === 'pay' ? <MarkPaidDialog bill={bill} onClose={() => setDialog(null)} /> : null}
      {dialog === 'void' ? <CancelBillDialog bill={bill} onClose={() => setDialog(null)} /> : null}
    </span>
  );
}

interface SettleDialogProps {
  bill: BillingInvoiceView;
  onClose: () => void;
}

function useSettled(onClose: () => void) {
  const { t } = useAppTranslation('plans');
  const queryClient = useQueryClient();
  return (message: 'bills.paid' | 'bills.cancelled') => {
    void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
    toast({ tone: 'success', title: t(message) });
    onClose();
  };
}

function MarkPaidDialog({ bill, onClose }: SettleDialogProps) {
  const { t } = useAppTranslation('plans');
  const settled = useSettled(onClose);
  return (
    <FormDialog
      onClose={onClose}
      title={t('bills.markPaidTitle', { number: bill.number })}
      description={t('bills.markPaidHint')}
      submitLabel={t('bills.markPaid')}
      initialValues={{ paidOn: todayIso(), reference: '' }}
      onSubmit={async (_, { values }) => {
        await markBillPaid(bill.id, { paidOn: values.paidOn, reference: values.reference.trim() });
        settled('bills.paid');
      }}
      fields={[
        { name: 'paidOn', type: 'date', label: t('bills.paidOnLabel'), required: t('bills.dateError'), validation: { min: bill.issuedOn, max: todayIso(), message: t('bills.dateError') } },
        { name: 'reference', type: 'text', label: t('bills.referenceLabel'), hint: t('bills.referenceHint'), required: t('bills.referenceError'), validation: { maxLength: 200 } },
      ]}
    />
  );
}

function CancelBillDialog({ bill, onClose }: SettleDialogProps) {
  const { t } = useAppTranslation('plans');
  const settled = useSettled(onClose);
  return (
    <FormDialog
      onClose={onClose}
      title={t('bills.cancelTitle', { number: bill.number })}
      description={t('bills.cancelHint')}
      submitLabel={t('bills.cancelBill')}
      submitVariant="danger"
      initialValues={{ reason: '' }}
      onSubmit={async (_, { values }) => {
        await voidBill(bill.id, values.reason.trim());
        settled('bills.cancelled');
      }}
      fields={[
        { name: 'reason', type: 'textarea', label: t('bills.reasonLabel'), required: t('bills.reasonError'), validation: { minLength: 3, maxLength: 500, message: t('bills.reasonError') } },
      ]}
    />
  );
}
