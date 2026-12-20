import type { Gstr3bView } from '@books/shared';
import { Landmark } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useVoucherOutcome } from './useVoucherOutcome.js';
import { useBankingDefaults } from '../../../entities/banking-document/index.js';
import { useCreateGstVoucher } from '../../../entities/gst/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, MoneyField, Select } from '../../../shared/ui/index.js';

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
  const open = true;
  const setOpen = (next: boolean) => {
    if (!next) onClose();
  };
  const defaults = useBankingDefaults();
  const ledgers = defaults.data?.cashBankLedgers ?? [];
  const cash = view?.t61.cashPayable.total ?? '0.00';
  const [ledgerId, setLedgerId] = useState('');
  const [amount, setAmount] = useState(cash);
  const [date, setDate] = useState(todayIso());
  const [challan, setChallan] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setAmount(isPositiveMoney(cash) ? cash : '');
      setDate(todayIso());
      setChallan('');
      setTouched(false);
    }
  }, [open, cash]);
  useEffect(() => {
    if (open && ledgerId === '' && defaults.data) {
      setLedgerId(defaults.data.defaultPaymentLedger?.id ?? defaults.data.cashBankLedgers[0]?.id ?? '');
    }
  }, [open, ledgerId, defaults.data]);

  const ledgerError = ledgerId === '' ? t('gst:vouchers.payment.ledgerRequired') : undefined;
  const amountError = !isPositiveMoney(amount) ? t('gst:vouchers.payment.amountRequired') : undefined;
  const dateError = date === '' ? t('gst:vouchers.dateRequired') : undefined;

  async function create() {
    setTouched(true);
    if (ledgerError || amountError || dateError) return;
    try {
      const result = await mutation.mutateAsync({
        kind: 'payment',
        date,
        bankLedgerId: ledgerId,
        amount,
        ...(challan.trim() ? { challanNumber: challan.trim() } : {}),
      });
      setOpen(false);
      outcome.created(result.voucherId, result.warnings);
    } catch (error) {
      if (outcome.failed(error)) setOpen(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !mutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('gst:vouchers.payment.title')}</DialogTitle>
            <DialogDescription>{t('gst:vouchers.payment.description')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {defaults.isError ? <Alert tone="warning" title={t('gst:vouchers.payment.noBanking')} /> : null}
            <FormField label={t('gst:vouchers.payment.ledger')} required {...(touched && ledgerError ? { error: ledgerError } : {})}>
              <Select
                value={ledgerId}
                onValueChange={setLedgerId}
                placeholder={t('gst:vouchers.payment.ledgerPlaceholder')}
                options={ledgers.map((l) => ({
                  value: l.id,
                  label: l.bankAccount ? `${l.name} ••${l.bankAccount.accountNumberLast4}` : l.name,
                }))}
                disabled={mutation.isPending}
              />
            </FormField>
            <FormField label={t('gst:vouchers.payment.amount')} required hint={t('gst:vouchers.payment.amountHint')} {...(touched && amountError ? { error: amountError } : {})}>
              <MoneyField value={amount} onChange={setAmount} disabled={mutation.isPending} />
            </FormField>
            <FormField label={t('gst:vouchers.date')} required {...(touched && dateError ? { error: dateError } : {})}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={mutation.isPending} />
            </FormField>
            <FormField label={t('gst:vouchers.payment.challan')} hint={t('gst:vouchers.payment.challanHint')}>
              <Input value={challan} maxLength={30} onChange={(e) => setChallan(e.target.value)} disabled={mutation.isPending} />
            </FormField>
            <p className="text-sm text-text-muted">{t('gst:vouchers.draftNote')}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={mutation.isPending} onClick={() => void create()}>
              {t('gst:vouchers.payment.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
