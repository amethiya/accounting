import { TDS_FIRST_DATE, tdsTaxOn } from '@books/shared';
import type { TdsKind, TdsPendingRow } from '@books/shared';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { BankingCounterpartyCombobox } from '../../../entities/banking-document/index.js';
import type { BankingCounterpartyValue } from '../../../entities/banking-document/index.js';
import { previewRate, sectionsFor, useCreateTdsEntry, useTdsSections } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { formatMoney, formatPercent, isPositiveMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Checkbox,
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

export interface RecordTdsDialogProps {
  kind: TdsKind;
  /** The bill, expense or invoice the tax belongs to; `null` records tax on something that has no document here. */
  row: TdsPendingRow | null;
  /** From the server: this person may post, otherwise a draft goes to whoever approves vouchers. */
  canPost: boolean;
  onClose: () => void;
}

/** Records one deduction (or collection). The server works out the rate and tax again; what is shown here is a preview. */
export function RecordTdsDialog({ kind, row, canPost, onClose }: RecordTdsDialogProps) {
  const { t } = useTdsTranslation();
  const navigate = useNavigate();
  const sections = useTdsSections();
  const create = useCreateTdsEntry();
  // One reference per opened form: a double click or a retry after a lost reply never records the tax twice.
  const clientRef = useRef(crypto.randomUUID());
  const [party, setParty] = useState<BankingCounterpartyValue | null>(null);
  const [sectionCode, setSectionCode] = useState(row?.sectionCode ?? '');
  const [date, setDate] = useState(row?.liableOn ?? todayIso());
  const [base, setBase] = useState(row?.base ?? '');
  const [hasCertificate, setHasCertificate] = useState(false);
  const [certNumber, setCertNumber] = useState('');
  const [certRate, setCertRate] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);

  const options = sectionsFor(sections.data ?? [], kind, row?.pan ?? null);
  const section = options.find((s) => s.code === sectionCode);
  // Without a document the party's PAN is not known here, so the preview shows the normal rate and says so.
  const normalRate = section ? (row ? previewRate(section, row.pan) : section.rate) : null;
  const typedRate = normalizeDecimalInput(certRate, 4);
  const rate = hasCertificate ? typedRate : normalRate;
  const tax = rate !== null && isPositiveMoney(base) ? tdsTaxOn(base, rate) : null;
  const partyId = row?.partyId ?? party?.id ?? null;

  const errors = {
    party: partyId ? undefined : t('tds:record.error.party'),
    section: section ? undefined : t('tds:record.error.section'),
    date: date >= (row?.documentDate ?? TDS_FIRST_DATE) && date <= todayIso() ? undefined : t('tds:record.error.date', { from: formatDate(row?.documentDate ?? TDS_FIRST_DATE) }),
    base: isPositiveMoney(base) ? undefined : t('tds:record.error.base'),
    certNumber: !hasCertificate || certNumber.trim() ? undefined : t('tds:record.error.certNumber'),
    certRate: !hasCertificate || typedRate !== null ? undefined : t('tds:record.error.certRate'),
  };
  const show = (e: string | undefined) => (touched && e ? { error: e } : {});

  async function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean) || !partyId) return;
    try {
      const result = await create.mutateAsync({
        clientRef: clientRef.current,
        kind,
        partyId,
        sectionCode,
        sourceType: row?.sourceType ?? 'manual',
        ...(row ? { sourceId: row.sourceId } : {}),
        deductionDate: date,
        base,
        ...(hasCertificate && typedRate !== null ? { certificate: { number: certNumber.trim(), rate: typedRate } } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        post: canPost,
      });
      // An amount limit can turn a posting into a draft, so the answer decides what is said.
      const booked = result.entry.state !== 'draft';
      onClose();
      toast({
        tone: 'success',
        title: t(booked ? 'tds:record.done' : 'tds:record.draftDone', { tax: formatMoney(result.entry.tax) }),
        ...(booked ? (result.matchedToBill ? { description: t('tds:record.matched') } : {}) : { description: t('tds:draftNext') }),
        action: { label: t('tds:openVoucher'), onClick: () => void navigate(`/accounting/vouchers/${result.entry.voucherId}`) },
      });
    } catch {
      // shown through create.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !create.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`tds:record.title.${kind}`)}</DialogTitle>
          <DialogDescription>
            {row ? t('tds:record.forDocument', { party: row.partyName, number: row.sourceNumber ?? '', date: formatDate(row.documentDate) }) : t(`tds:record.manual.${kind}`)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {create.error ? <Alert tone="danger" title={translateApiError(create.error)} /> : null}
          {sections.error ? <Alert tone="danger" title={translateApiError(sections.error)} /> : null}
          {row ? null : (
            <FormField label={t('tds:col.party')} required {...show(errors.party)}>
              <BankingCounterpartyCombobox value={party} onChange={setParty} clearable />
            </FormField>
          )}
          <FormField label={t('tds:col.section')} required {...show(errors.section)}>
            <Select
              value={sectionCode}
              onValueChange={setSectionCode}
              placeholder={t('tds:parties.choose')}
              options={options.map((s) => ({ value: s.code, label: `${s.name} (${formatPercent(s.rate)})` }))}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t(`tds:record.base.${kind}`)} required hint={t(`tds:record.baseHint.${kind}`)} {...show(errors.base)}>
              <MoneyField value={base} onChange={setBase} />
            </FormField>
            <FormField label={t(`tds:record.date.${kind}`)} required {...show(errors.date)}>
              <Input type="date" value={date} max={todayIso()} min={row?.documentDate ?? TDS_FIRST_DATE} onChange={(e) => setDate(e.target.value)} />
            </FormField>
          </div>
          <Checkbox checked={hasCertificate} onChange={(e) => setHasCertificate(e.target.checked)} label={t('tds:record.certificate')} />
          {hasCertificate ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label={t('tds:record.certNumber')} required {...show(errors.certNumber)}>
                <Input value={certNumber} maxLength={30} onChange={(e) => setCertNumber(e.target.value)} />
              </FormField>
              <FormField label={t('tds:record.certRate')} required {...show(errors.certRate)}>
                <Input value={certRate} inputMode="decimal" onChange={(e) => setCertRate(e.target.value)} />
              </FormField>
            </div>
          ) : null}
          <FormField label={t('tds:record.note')}>
            <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          <div className="rounded-md border border-border bg-surface-muted p-3" aria-live="polite">
            <p className="text-sm text-text-muted">{rate !== null ? t('tds:record.taxAt', { rate: formatPercent(rate) }) : t('tds:col.tax')}</p>
            <p className="text-2xl font-semibold tabular-nums text-text">{tax ? formatMoney(tax) : '—'}</p>
            <p className="text-xs text-text-muted">
              {row ? (row.rateReason === 'no_pan' && !hasCertificate ? t('tds:record.noPan') : t(`tds:record.effect.${kind}`)) : t('tds:record.panRule')}
            </p>
          </div>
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
