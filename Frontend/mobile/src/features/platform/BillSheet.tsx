import type { BillingInvoiceView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { markBillPaid } from '../../shared/api/endpoints';
import { errorText, platformText, useT } from '../../shared/i18n';
import { formatDate, toIsoDate } from '../../shared/lib/dates';
import { formatMoney } from '../../shared/lib/money';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Chip, DateField, Field, ListRow, Notice, Row, Sheet, Txt } from '../../shared/ui';
import type { Tone } from '../../shared/ui';

type BillState = BillingInvoiceView['status'] | 'overdue';
const tones: Record<BillState, Tone> = { open: 'info', overdue: 'warning', paid: 'success', void: 'neutral' };
const stateOf = (bill: BillingInvoiceView): BillState => (bill.status === 'open' && bill.dueOn < toIsoDate(new Date()) ? 'overdue' : bill.status);

function PaidForm({ bill, onDone, onBack }: { bill: BillingInvoiceView; onDone: () => void; onBack: () => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [paidOn, setPaidOn] = useState(toIsoDate(new Date()));
  const [reference, setReference] = useState('');
  const [tried, setTried] = useState(false);
  const wrongDay = paidOn === '' || paidOn < bill.issuedOn || paidOn > toIsoDate(new Date());
  const pay = useMutation({ mutationFn: () => markBillPaid(bill.id, { paidOn, reference: reference.trim() }), onSuccess: onDone, onSettled: () => queryClient.invalidateQueries({ queryKey: [...key] }) });
  const submit = () => {
    setTried(true);
    if (!wrongDay && reference.trim()) pay.mutate();
  };
  return (
    <Sheet open title={t('platform.markPaidTitle', { number: bill.number })} busy={pay.isPending} onClose={onBack}>
      <Txt>{t('platform.markPaidBody')}</Txt>
      <Row label={bill.subject.name} value={formatMoney(bill.payable)} strong />
      <DateField label={t('platform.paidOn')} value={paidOn} onChange={setPaidOn} error={tried && wrongDay ? t('platform.paidOnWrong') : null} />
      <Field label={t('platform.reference')} hint={t('platform.referenceHint')} value={reference} onChangeText={setReference} maxLength={200} error={tried && !reference.trim() ? t('platform.referenceMissing') : null} />
      {pay.isError ? <Notice tone="danger">{errorText(pay.error)}</Notice> : null}
      <Button label={t('platform.markPaid')} busy={pay.isPending} onPress={submit} />
      <Button kind="plain" label={t('actions.back')} disabled={pay.isPending} onPress={onBack} />
    </Sheet>
  );
}

/** One bill of the platform to a customer, with what can be done about it. */
export function BillRow({ bill, onPaid }: { bill: BillingInvoiceView; onPaid: (text: string) => void }) {
  const { t } = useT();
  const { can } = useAccess();
  const [open, setOpen] = useState<'bill' | 'paid' | null>(null);
  const state = stateOf(bill);
  const mayMark = bill.status === 'open' && can('plans.approve');
  return (
    <>
      <ListRow
        title={bill.subject.name}
        amount={formatMoney(bill.payable)}
        caption={[bill.number, bill.paidOn ? t('platform.paidOnDay', { date: formatDate(bill.paidOn) }) : t('platform.payBy', { date: formatDate(bill.dueOn) })].join(' · ')}
        chips={<Chip tone={tones[state]} label={platformText(`bill.${state}`)} />}
        onPress={() => setOpen('bill')}
      />
      {open === 'bill' ? (
        <Sheet open title={bill.number} onClose={() => setOpen(null)}>
          <Chip tone={tones[state]} label={platformText(`bill.${state}`)} />
          <Row label={t('platform.customer')} value={bill.subject.name} />
          <Row label={t('platform.plan')} value={bill.planName} />
          <Row label={t('bills.date')} value={formatDate(bill.issuedOn)} />
          <Row label={t('bills.dueDate')} value={formatDate(bill.dueOn)} />
          <Row label={t('bills.taxable')} value={formatMoney(bill.subtotal)} />
          <Row label={bill.taxLabel ?? t('bills.tax')} value={formatMoney(bill.taxAmount)} />
          <Row label={t('bills.total')} value={formatMoney(bill.payable)} strong />
          {bill.paymentReference ? <Row label={t('platform.reference')} value={bill.paymentReference} /> : null}
          {mayMark ? <Button label={t('platform.markPaid')} onPress={() => setOpen('paid')} /> : null}
          <Button kind="plain" label={t('actions.close')} onPress={() => setOpen(null)} />
        </Sheet>
      ) : null}
      {open === 'paid' ? (
        <PaidForm
          bill={bill}
          onBack={() => setOpen('bill')}
          onDone={() => {
            setOpen(null);
            onPaid(t('platform.markedPaid', { number: bill.number }));
          }}
        />
      ) : null}
    </>
  );
}
