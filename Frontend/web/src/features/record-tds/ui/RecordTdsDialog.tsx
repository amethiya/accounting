import { TDS_FIRST_DATE, tdsTaxOn } from '@books/shared';
import type { TdsKind, TdsPendingRow } from '@books/shared';
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import { BankingCounterpartyCombobox } from '../../../entities/banking-document/index.js';
import type { BankingCounterpartyValue } from '../../../entities/banking-document/index.js';
import { previewRate, sectionsFor, useCreateTdsEntry, useTdsSections } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { formatMoney, formatPercent, isPositiveMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';
import { Alert, FormDialog, toast } from '../../../shared/ui/index.js';

interface Values {
  /** Asked only when there is no document. */
  party: BankingCounterpartyValue | null;
  sectionCode: string;
  base: string;
  deductionDate: string;
  hasCertificate: boolean;
  certNumber: string;
  certRate: string;
  note: string;
}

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
  const clientRef = useRef(newIdempotencyKey());
  const options = sectionsFor(sections.data ?? [], kind, row?.pan ?? null);
  const firstDate = row?.documentDate ?? TDS_FIRST_DATE;
  const dateWrong = t('tds:record.error.date', { from: formatDate(firstDate) });

  /** The rate and tax the server will arrive at. Without a document the PAN is not known, so this shows the normal rate and says so. */
  function preview({ sectionCode, base, hasCertificate, certRate }: Values) {
    const section = options.find((s) => s.code === sectionCode);
    const normalRate = section ? (row ? previewRate(section, row.pan) : section.rate) : null;
    const rate = hasCertificate ? normalizeDecimalInput(certRate, 4) : normalRate;
    return { rate, tax: rate !== null && isPositiveMoney(base) ? tdsTaxOn(base, rate) : null };
  }

  async function save(values: Values) {
    const { party, sectionCode, base, deductionDate, note } = values;
    const result = await create.mutateAsync({
      clientRef: clientRef.current,
      kind,
      partyId: row?.partyId ?? party?.id ?? '',
      sectionCode,
      sourceType: row?.sourceType ?? 'manual',
      ...(row ? { sourceId: row.sourceId } : {}),
      deductionDate,
      base,
      ...(values.hasCertificate ? { certificate: { number: values.certNumber.trim(), rate: normalizeDecimalInput(values.certRate, 4) ?? '' } } : {}),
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
  }

  return (
    <FormDialog
      onClose={onClose}
      columns={2}
      title={t(`tds:record.title.${kind}`)}
      description={row ? t('tds:record.forDocument', { party: row.partyName, number: row.sourceNumber ?? '', date: formatDate(row.documentDate) }) : t(`tds:record.manual.${kind}`)}
      submitLabel={t(canPost ? 'tds:record.confirm' : 'tds:saveDraft')}
      notice={sections.error ? <Alert tone="danger" title={translateApiError(sections.error)} /> : null}
      initialValues={
        {
          party: null,
          sectionCode: row?.sectionCode ?? '',
          base: row?.base ?? '',
          deductionDate: row?.liableOn ?? todayIso(),
          hasCertificate: false,
          certNumber: '',
          certRate: '',
          note: '',
        } as Values
      }
      onSubmit={(_, { values }) => save(values)}
      fields={[
        {
          name: 'party',
          type: 'custom',
          wide: true,
          label: t('tds:col.party'),
          required: t('tds:record.error.party'),
          show: () => row === null,
          render: ({ value, onChange }) => <BankingCounterpartyCombobox value={value as BankingCounterpartyValue | null} onChange={onChange} clearable />,
        },
        {
          name: 'sectionCode',
          type: 'select',
          wide: true,
          label: t('tds:col.section'),
          required: t('tds:record.error.section'),
          placeholder: t('tds:parties.choose'),
          options: options.map((s) => ({ value: s.code, label: `${s.name} (${formatPercent(s.rate)})` })),
          // The section kept with a document may no longer be on offer.
          validation: { custom: (code) => (options.some((s) => s.code === code) ? undefined : t('tds:record.error.section')) },
        },
        {
          name: 'base',
          type: 'money',
          label: t(`tds:record.base.${kind}`),
          hint: t(`tds:record.baseHint.${kind}`),
          required: t('tds:record.error.base'),
          validation: { min: '0.01', message: t('tds:record.error.base') },
        },
        { name: 'deductionDate', type: 'date', label: t(`tds:record.date.${kind}`), required: dateWrong, validation: { min: firstDate, max: todayIso(), message: dateWrong } },
        { name: 'hasCertificate', type: 'checkbox', wide: true, label: t('tds:record.certificate') },
        {
          name: 'certNumber',
          type: 'text',
          label: t('tds:record.certNumber'),
          required: t('tds:record.error.certNumber'),
          show: (v) => v.hasCertificate,
          validation: { maxLength: 30 },
        },
        {
          name: 'certRate',
          type: 'text',
          inputMode: 'decimal',
          label: t('tds:record.certRate'),
          required: t('tds:record.error.certRate'),
          show: (v) => v.hasCertificate,
          validation: { custom: (rate) => (normalizeDecimalInput(String(rate), 4) === null ? t('tds:record.error.certRate') : undefined) },
        },
        { name: 'note', type: 'text', wide: true, label: t('tds:record.note'), validation: { maxLength: 500 } },
      ]}
    >
      {({ values }) => {
        const { rate, tax } = preview(values);
        return (
          <div className="rounded-md border border-border bg-surface-muted p-3" aria-live="polite">
            <p className="text-sm text-text-muted">{rate !== null ? t('tds:record.taxAt', { rate: formatPercent(rate) }) : t('tds:col.tax')}</p>
            <p className="text-2xl font-semibold tabular-nums text-text">{tax ? formatMoney(tax) : '—'}</p>
            <p className="text-xs text-text-muted">
              {row ? (row.rateReason === 'no_pan' && !values.hasCertificate ? t('tds:record.noPan') : t(`tds:record.effect.${kind}`)) : t('tds:record.panRule')}
            </p>
          </div>
        );
      }}
    </FormDialog>
  );
}
