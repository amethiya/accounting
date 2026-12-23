import type { Gstr3bView } from '@books/shared';
import { Landmark } from 'lucide-react';
import { useState } from 'react';

import { useVoucherOutcome } from './useVoucherOutcome.js';
import { useBankingDefaults } from '../../../entities/banking-document/index.js';
import { useCreateGstVoucher } from '../../../entities/gst/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert, Button, FormDialog } from '../../../shared/ui/index.js';

export interface RecordPaymentActionProps {
  view: Gstr3bView | undefined;
  period: string;
}

/**
 * "Record tax payment" (T-1914 D6, Q-GST-19 A): the challan paid from a bank or cash account, as a DRAFT payment voucher. The
 * amount starts at the cash payable of the 3B. Needs `gst.create` and `accounting.create`; choosing the account needs `banking.view`.
 */
function PaymentDialog({ view, period, onClose }: RecordPaymentActionProps & { onClose: () => void }) {
  const { t } = useGstTranslation();
  const outcome = useVoucherOutcome('payment');
  const mutation = useCreateGstVoucher(period);
  const defaults = useBankingDefaults();
  const ledgers = defaults.data?.cashBankLedgers ?? [];
  const cash = view?.t61.cashPayable.total ?? '0.00';

  // The form starts with the usual bank account, so it waits for the accounts.
  if (defaults.isLoading) return null;
  return (
    <FormDialog
      onClose={onClose}
      title={t('gst:vouchers.payment.title')}
      description={t('gst:vouchers.payment.description')}
      submitLabel={t('gst:vouchers.payment.confirm')}
      notice={defaults.isError ? <Alert tone="warning" title={t('gst:vouchers.payment.noBanking')} /> : null}
      initialValues={{
        bankLedgerId: defaults.data?.defaultPaymentLedger?.id ?? ledgers[0]?.id ?? '',
        amount: isPositiveMoney(cash) ? cash : '',
        date: todayIso(),
        challanNumber: '',
      }}
      onSubmit={async (_, { values: { challanNumber, ...rest } }) => {
        try {
          const result = await mutation.mutateAsync({ kind: 'payment', ...rest, ...(challanNumber.trim() ? { challanNumber: challanNumber.trim() } : {}) });
          onClose();
          outcome.created(result.voucherId, result.warnings);
        } catch (error) {
          if (outcome.failed(error)) onClose();
        }
      }}
      fields={[
        {
          name: 'bankLedgerId',
          type: 'select',
          label: t('gst:vouchers.payment.ledger'),
          placeholder: t('gst:vouchers.payment.ledgerPlaceholder'),
          required: t('gst:vouchers.payment.ledgerRequired'),
          options: ledgers.map((l) => ({ value: l.id, label: l.bankAccount ? `${l.name} ••${l.bankAccount.accountNumberLast4}` : l.name })),
        },
        {
          name: 'amount',
          type: 'money',
          label: t('gst:vouchers.payment.amount'),
          hint: t('gst:vouchers.payment.amountHint'),
          required: t('gst:vouchers.payment.amountRequired'),
          validation: { min: '0.01', message: t('gst:vouchers.payment.amountRequired') },
        },
        { name: 'date', type: 'date', label: t('gst:vouchers.date'), required: t('gst:vouchers.dateRequired') },
        { name: 'challanNumber', type: 'text', label: t('gst:vouchers.payment.challan'), hint: t('gst:vouchers.payment.challanHint'), validation: { maxLength: 30 } },
      ]}
    >
      {() => <p className="text-sm text-text-muted">{t('gst:vouchers.draftNote')}</p>}
    </FormDialog>
  );
}

export function RecordPaymentAction({ view, period }: RecordPaymentActionProps) {
  const { t } = useGstTranslation();
  const allowed = useAllPermissions(['gst.create', 'accounting.create']);
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <Button type="button" variant="outline" disabled={!view} onClick={() => setOpen(true)}>
        <Landmark aria-hidden="true" className="size-4" />
        {t('gst:vouchers.payment.button')}
      </Button>
      {open ? <PaymentDialog view={view} period={period} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
