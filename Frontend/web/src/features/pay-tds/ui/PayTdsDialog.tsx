import { tdsLateInterest } from '@books/shared';
import type { TdsEntryView, TdsKind } from '@books/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useBankingDefaults } from '../../../entities/banking-document/index.js';
import { useCreateTdsDeposit } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  MoneyField,
  Select,
  toast,
} from '../../../shared/ui/index.js';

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
  const clientRef = useRef(crypto.randomUUID());
  const ledgers = defaults.data?.cashBankLedgers ?? [];
  const [ledgerId, setLedgerId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [typedInterest, setTypedInterest] = useState<string | null>(null);
  const [fee, setFee] = useState('');
  const [bsrCode, setBsrCode] = useState('');
  const [serial, setSerial] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (ledgerId === '' && defaults.data) setLedgerId(defaults.data.defaultPaymentLedger?.id ?? defaults.data.cashBankLedgers[0]?.id ?? '');
  }, [ledgerId, defaults.data]);

  const earliest = entries.reduce((a, e) => (e.deductionDate > a ? e.deductionDate : a), '');
  const dateOk = date !== '' && date >= earliest && date <= todayIso();
  const suggested = useMemo(() => (dateOk ? sumMoney(entries.map((e) => tdsLateInterest(e.tax, e.deductionDate, date))) : '0.00'), [entries, date, dateOk]);
  const interest = typedInterest ?? suggested;
  const tax = sumMoney(entries.map((e) => e.tax));
  const total = sumMoney([tax, interest || '0', fee || '0']);
  const errors = {
    ledger: ledgerId ? undefined : t('tds:pay.error.ledger'),
    date: dateOk ? undefined : t('tds:pay.error.date', { from: formatDate(earliest) }),
    bsr: bsrCode === '' || /^\d{7}$/.test(bsrCode) ? undefined : t('tds:pay.error.bsr'),
    serial: serial === '' || /^\d{1,5}$/.test(serial) ? undefined : t('tds:pay.error.serial'),
  };
  const show = (e: string | undefined) => (touched && e ? { error: e } : {});

  async function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    try {
      const deposit = await create.mutateAsync({
        clientRef: clientRef.current,
        kind,
        entryIds: entries.map((e) => e.id),
        depositDate: date,
        bankLedgerId: ledgerId,
        interest: interest || '0',
        fee: fee || '0',
        ...(bsrCode ? { bsrCode } : {}),
        ...(serial ? { challanSerial: serial } : {}),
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
    } catch {
      // shown through create.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !create.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('tds:pay.title')}</DialogTitle>
          <DialogDescription>{t('tds:pay.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {create.error ? <Alert tone="danger" title={translateApiError(create.error)} /> : null}
          {defaults.error ? <Alert tone="warning" title={t('tds:pay.noAccounts')} /> : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t('tds:pay.date')} required {...show(errors.date)}>
              <Input type="date" value={date} min={earliest} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
            </FormField>
            <FormField label={t('tds:pay.ledger')} required {...show(errors.ledger)}>
              <Select
                value={ledgerId}
                onValueChange={setLedgerId}
                options={ledgers.map((l) => ({ value: l.id, label: l.bankAccount ? `${l.name} ••${l.bankAccount.accountNumberLast4}` : l.name }))}
              />
            </FormField>
            <FormField label={t('tds:pay.interest')} hint={t('tds:pay.interestHint')}>
              <MoneyField value={interest} onChange={setTypedInterest} />
            </FormField>
            <FormField label={t('tds:pay.fee')} hint={t('tds:pay.feeHint')}>
              <MoneyField value={fee} onChange={setFee} />
            </FormField>
            <FormField label={t('tds:pay.bsr')} hint={t('tds:pay.challanHint')} {...show(errors.bsr)}>
              <Input value={bsrCode} inputMode="numeric" maxLength={7} onChange={(e) => setBsrCode(e.target.value.trim())} />
            </FormField>
            <FormField label={t('tds:pay.serial')} {...show(errors.serial)}>
              <Input value={serial} inputMode="numeric" maxLength={5} onChange={(e) => setSerial(e.target.value.trim())} />
            </FormField>
          </div>
          <div className="rounded-md border border-border bg-surface-muted p-3" aria-live="polite">
            <p className="text-sm text-text-muted">{t('tds:pay.totalFor', { count: entries.length, tax: formatMoney(tax) })}</p>
            <p className="text-2xl font-semibold tabular-nums text-text">{formatMoney(total)}</p>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={create.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={create.isPending} onClick={() => void submit()}>
            {t(canPost ? 'tds:pay.confirm' : 'tds:saveDraft')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
