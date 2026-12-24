import { TDS_FIRST_DATE } from '@books/shared';
import type { TdsHeldSuggestion } from '@books/shared';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { BankingCounterpartyCombobox } from '../../../entities/banking-document/index.js';
import type { BankingCounterpartyValue } from '../../../entities/banking-document/index.js';
import { useCreateTdsHeld, useTdsHeldInvoices } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { compareMoney, formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, MoneyField, Select, toast } from '../../../shared/ui/index.js';

const NO_INVOICE = 'none';

export interface RecordHeldTaxDialogProps {
  /** An invoice that looks short by the tax, or `null` to start empty. */
  from: TdsHeldSuggestion | null;
  /** From the server: this person may post, otherwise a draft goes to whoever approves vouchers. */
  canPost: boolean;
  onClose: () => void;
}

/** Records tax a customer held back: the invoice shows as paid, and the amount becomes tax we can claim. */
export function RecordHeldTaxDialog({ from, canPost, onClose }: RecordHeldTaxDialogProps) {
  const { t } = useTdsTranslation();
  const navigate = useNavigate();
  const create = useCreateTdsHeld();
  // One reference per opened form: a double click or a retry after a lost reply never records the tax twice.
  const clientRef = useRef(newIdempotencyKey());
  const [party, setParty] = useState<BankingCounterpartyValue | null>(null);
  const [invoiceId, setInvoiceId] = useState(from?.invoiceId ?? '');
  const [heldOn, setHeldOn] = useState(todayIso());
  const [tax, setTax] = useState(from?.unpaid ?? '');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);

  const partyId = from?.partyId ?? party?.id ?? null;
  const invoices = useTdsHeldInvoices(from ? null : partyId);
  const invoice = from ? { date: from.invoiceDate, unpaid: from.unpaid } : invoices.data?.find((i) => i.id === invoiceId);
  const earliest = invoice && invoice.date > TDS_FIRST_DATE ? invoice.date : TDS_FIRST_DATE;
  const errors = {
    party: partyId ? undefined : t('tds:held.error.party'),
    invoice: invoiceId ? undefined : t('tds:held.error.invoice'),
    heldOn: heldOn >= earliest && heldOn <= todayIso() ? undefined : t('tds:record.error.date', { from: formatDate(earliest) }),
    tax: !isPositiveMoney(tax)
      ? t('tds:record.error.base')
      : invoice && compareMoney(tax, invoice.unpaid) > 0
        ? t('tds:held.error.tooMuch', { unpaid: formatMoney(invoice.unpaid) })
        : undefined,
  };
  const show = (e: string | undefined) => (touched && e ? { error: e } : {});

  async function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean) || !partyId) return;
    try {
      const entry = await create.mutateAsync({
        clientRef: clientRef.current,
        partyId,
        ...(invoiceId === NO_INVOICE ? {} : { invoiceId }),
        heldOn,
        tax,
        ...(note.trim() ? { note: note.trim() } : {}),
        post: canPost,
      });
      const booked = entry.state !== 'draft';
      onClose();
      toast({
        tone: 'success',
        title: t(booked ? 'tds:record.done' : 'tds:record.draftDone', { tax: formatMoney(entry.tax) }),
        ...(booked ? {} : { description: t('tds:draftNext') }),
        action: { label: t('tds:openVoucher'), onClick: () => void navigate(`/accounting/vouchers/${entry.voucherId}`) },
      });
    } catch {
      // shown through create.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !create.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('tds:held.record.title')}</DialogTitle>
          <DialogDescription>{from ? t('tds:record.forDocument', { party: from.partyName, number: from.invoiceNumber, date: formatDate(from.invoiceDate) }) : t('tds:held.record.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {create.error ? <Alert tone="danger" title={translateApiError(create.error)} /> : null}
          {from ? null : (
            <>
              <FormField label={t('tds:held.col.customer')} required {...show(errors.party)}>
                <BankingCounterpartyCombobox
                  value={party}
                  onChange={(next) => {
                    setParty(next);
                    setInvoiceId('');
                  }}
                  clearable
                />
              </FormField>
              <FormField label={t('tds:held.col.invoice')} required {...show(errors.invoice)}>
                <Select
                  value={invoiceId}
                  disabled={!partyId || invoices.isPending}
                  onValueChange={setInvoiceId}
                  placeholder={t('tds:held.record.chooseInvoice')}
                  options={[
                    ...(invoices.data ?? []).map((i) => ({ value: i.id, label: t('tds:held.record.invoiceOption', { number: i.number, date: formatDate(i.date), unpaid: formatMoney(i.unpaid) }) })),
                    { value: NO_INVOICE, label: t('tds:held.record.noInvoice') },
                  ]}
                />
              </FormField>
              {invoices.error ? <Alert tone="danger" title={translateApiError(invoices.error)} /> : null}
            </>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t('tds:held.col.tax')} required {...show(errors.tax)}>
              <MoneyField value={tax} onChange={setTax} />
            </FormField>
            <FormField label={t('tds:held.record.date')} required hint={t('tds:held.record.dateHint')} {...show(errors.heldOn)}>
              <Input type="date" value={heldOn} min={earliest} max={todayIso()} onChange={(e) => setHeldOn(e.target.value)} />
            </FormField>
          </div>
          <FormField label={t('tds:record.note')}>
            <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          <Alert tone="info" title={t('tds:held.record.effect')} />
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={create.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={create.isPending} onClick={() => void submit()}>
            {t(canPost ? 'tds:record.confirm' : 'tds:saveDraft')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
