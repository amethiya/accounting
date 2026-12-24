import { tdsLateInterest } from '@books/shared';
import type { TdsEntryView, TdsKind } from '@books/shared';
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import { useBankingDefaults } from '../../../entities/banking-document/index.js';
import { useCreateTdsDeposit } from '../../../entities/tds/index.js';
import { useTdsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { Alert, FormDialog, toast } from '../../../shared/ui/index.js';

export interface PayTdsDialogProps {
  kind: TdsKind;
  entries: TdsEntryView[];
  canPost: boolean;
  onClose: () => void;
}

/** Records a tax payment already made to the government. It moves no money itself. Late interest is worked out and can be changed. */
export function PayTdsDialog({ kind, entries, canPost, onClose }: PayTdsDialogProps) {
  const { t } = useTdsTranslation();
  const navigate = useNavigate();
  const create = useCreateTdsDeposit();
  const defaults = useBankingDefaults();
  const clientRef = useRef(newIdempotencyKey());
  const ledgers = defaults.data?.cashBankLedgers ?? [];

  const today = todayIso();
  const earliest = entries.reduce((a, e) => (e.deductionDate > a ? e.deductionDate : a), '');
  const tax = sumMoney(entries.map((e) => e.tax));
  const interestOn = (date: string) => (date >= earliest && date <= today ? sumMoney(entries.map((e) => tdsLateInterest(e.tax, e.deductionDate, date))) : '0.00');

  // The form starts with the usual bank account, so it waits for the accounts.
  if (defaults.isLoading) return null;
  return (
    <FormDialog
      onClose={onClose}
      columns={2}
      title={t('tds:pay.title')}
      description={t('tds:pay.description')}
      submitLabel={t(canPost ? 'tds:pay.confirm' : 'tds:saveDraft')}
      notice={defaults.error ? <Alert tone="warning" title={t('tds:pay.noAccounts')} /> : null}
      initialValues={{
        depositDate: today,
        bankLedgerId: defaults.data?.defaultPaymentLedger?.id ?? ledgers[0]?.id ?? '',
        interest: interestOn(today),
        fee: '',
        bsrCode: '',
        challanSerial: '',
      }}
      // The interest follows the date until someone types their own.
      derive={(patch, now) => (patch.depositDate !== undefined && now.interest === interestOn(now.depositDate) ? { ...patch, interest: interestOn(patch.depositDate) } : patch)}
      onSubmit={async (_, { values }) => {
        const deposit = await create.mutateAsync({
          clientRef: clientRef.current,
          kind,
          entryIds: entries.map((e) => e.id),
          depositDate: values.depositDate,
          bankLedgerId: values.bankLedgerId,
          interest: values.interest || '0',
          fee: values.fee || '0',
          ...(values.bsrCode ? { bsrCode: values.bsrCode } : {}),
          ...(values.challanSerial ? { challanSerial: values.challanSerial } : {}),
          post: canPost,
        });
        // An amount limit can turn a posting into a draft, so the answer decides what is said.
        const booked = deposit.state !== 'draft';
        onClose();
        toast({
          tone: 'success',
          title: t(booked ? 'tds:pay.done' : 'tds:pay.draftDone', { total: formatMoney(deposit.total) }),
          ...(booked ? {} : { description: t('tds:draftNext') }),
          action: { label: t('tds:openVoucher'), onClick: () => void navigate(`/accounting/vouchers/${deposit.voucherId}`) },
        });
      }}
      fields={[
        {
          name: 'depositDate',
          type: 'date',
          label: t('tds:pay.date'),
          required: t('tds:pay.error.date', { from: formatDate(earliest) }),
          validation: { min: earliest, max: today, message: t('tds:pay.error.date', { from: formatDate(earliest) }) },
        },
        {
          name: 'bankLedgerId',
          type: 'select',
          label: t('tds:pay.ledger'),
          required: t('tds:pay.error.ledger'),
          options: ledgers.map((l) => ({ value: l.id, label: l.bankAccount ? `${l.name} ••${l.bankAccount.accountNumberLast4}` : l.name })),
        },
        { name: 'interest', type: 'money', label: t('tds:pay.interest'), hint: t('tds:pay.interestHint') },
        { name: 'fee', type: 'money', label: t('tds:pay.fee'), hint: t('tds:pay.feeHint') },
        {
          name: 'bsrCode',
          type: 'number',
          label: t('tds:pay.bsr'),
          hint: t('tds:pay.challanHint'),
          validation: { maxLength: 7, pattern: /^\d{7}$/, message: t('tds:pay.error.bsr') },
        },
        { name: 'challanSerial', type: 'number', label: t('tds:pay.serial'), validation: { maxLength: 5 } },
      ]}
    >
      {({ values }) => (
        <div className="rounded-md border border-border bg-surface-muted p-3" aria-live="polite">
          <p className="text-sm text-text-muted">{t('tds:pay.totalFor', { count: entries.length, tax: formatMoney(tax) })}</p>
          <p className="text-2xl font-semibold tabular-nums text-text">{formatMoney(sumMoney([tax, values.interest || '0', values.fee || '0']))}</p>
        </div>
      )}
    </FormDialog>
  );
}
