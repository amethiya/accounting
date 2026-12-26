import { itcCreditFilter } from '@books/shared';
import type { GstPaymentRow, ItcRegisterRow, RcmRegisterRow } from '@books/shared';

import { DocNumberCell } from './registerCells.js';
import { RegisterFrame } from './RegisterFrame.js';
import { useRegisterUrl } from './registerHooks.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { useGstPaymentRegister, useItcRegister, useRcmRegister } from '../../entities/report/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { EmptyState, FadeIn } from '../../shared/ui/index.js';
import { DrillLink, RegisterChoiceFilter } from '../../widgets/register-table/index.js';
import { ReportTable } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

/** T-6705: the reverse charge, input credit and GST payment registers. */
const DOCUMENT_LINK = {
  purchase_bill: { base: '/purchase/bills', permission: 'purchase.view' },
  debit_note: { base: '/purchase/debit-notes', permission: 'purchase.view' },
  expense: { base: '/expenses', permission: 'expenses.view' },
} as const;

type InwardLine = Partial<RcmRegisterRow & ItcRegisterRow> & Record<string, unknown>;

function useInwardColumns(extra: ('credit' | 'taken' | 'blocked' | 'reversed')[]): ReportTableColumn<InwardLine>[] {
  const { t } = useAppTranslation('reports');
  const money = (key: 'taxable' | 'igst' | 'cgst' | 'sgst' | 'cess' | 'tax' | 'credit' | 'taken' | 'blocked' | 'reversed'): ReportTableColumn<InwardLine> => ({
    key,
    header: t(`gstRegisters.col.${key}`),
    kind: 'signed_money',
  });
  return [
    {
      key: 'number',
      header: t('gstRegisters.col.number'),
      render: ({ kind, data }) => {
        if (kind === 'total' || !data.documentType) return t('gstRegisters.total');
        const link = DOCUMENT_LINK[data.documentType];
        return <DocNumberCell to={`${link.base}/${data.documentId ?? ''}`} permission={link.permission} number={data.number ?? null} />;
      },
    },
    { key: 'date', header: t('gstRegisters.col.date'), kind: 'date' },
    { key: 'documentType', header: t('gstRegisters.col.type'), render: ({ data }) => (data.documentType ? t(`gstRegisters.type.${data.documentType}`) : null) },
    { key: 'supplierName', header: t('gstRegisters.col.supplier') },
    { key: 'supplierGstin', header: t('gstRegisters.col.gstin') },
    ...(['taxable', 'igst', 'cgst', 'sgst', 'cess', 'tax'] as const).map(money),
    ...extra.map(money),
  ];
}

const inwardRows = (rows: readonly (RcmRegisterRow | ItcRegisterRow)[], totals: object): ReportTableRow<InwardLine>[] => [
  ...rows.map((r): ReportTableRow<InwardLine> => ({ id: r.documentId, kind: 'data', data: { ...r } })),
  { id: 'total', kind: 'total', data: { ...totals } },
];

export function RcmRegisterPage() {
  return (
    <ReportGate reportKey="rcm_register">
      <RcmRegisterBody />
    </ReportGate>
  );
}

function RcmRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const query = useRcmRegister(reg.range, reg.enabled);
  const columns = useInwardColumns(['credit']);
  const data = query.data;
  return (
    <RegisterFrame reportKey="rcm_register" reg={reg} query={query} exportParams={{ ...reg.range }} summary={[]}>
      {data ? (
        data.rows.length === 0 ? (
          <EmptyState title={t('gstRegisters.rcm.empty')} description={t('gstRegisters.rcm.emptyBody')} />
        ) : (
          <FadeIn className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">{t('gstRegisters.rcm.hint')}</p>
            <ReportTable<InwardLine> caption={t('items.rcm_register.title')} columns={columns} rows={inwardRows(data.rows, data.totals)} />
          </FadeIn>
        )
      ) : null}
    </RegisterFrame>
  );
}

export function ItcRegisterPage() {
  return (
    <ReportGate reportKey="itc_register">
      <ItcRegisterBody />
    </ReportGate>
  );
}

function ItcRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const credit = u.oneOf('credit', itcCreditFilter.options);
  const params = { ...reg.range, ...(credit ? { credit } : {}) };
  const query = useItcRegister(params, reg.enabled);
  const columns = useInwardColumns(['taken', 'blocked', 'reversed']);
  const data = query.data;
  const all = t('gstRegisters.itc.all');
  return (
    <RegisterFrame
      reportKey="itc_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('gstRegisters.itc.filter'), value: credit ? t(`gstRegisters.itc.${credit}`) : all }]}
      filters={
        <RegisterChoiceFilter
          label={t('gstRegisters.itc.filter')}
          value={credit}
          allLabel={all}
          options={itcCreditFilter.options.map((v) => ({ value: v, label: t(`gstRegisters.itc.${v}`) }))}
          onChange={(v) => u.setChoice('credit', v)}
        />
      }
    >
      {data ? (
        data.rows.length === 0 ? (
          <EmptyState title={t('gstRegisters.itc.empty')} description={t('registers.empty.body')} />
        ) : (
          <FadeIn className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">{t('gstRegisters.itc.hint')}</p>
            <ReportTable<InwardLine> caption={t('items.itc_register.title')} columns={columns} rows={inwardRows(data.rows, data.totals)} />
          </FadeIn>
        )
      ) : null}
    </RegisterFrame>
  );
}

export function GstPaymentRegisterPage() {
  return (
    <ReportGate reportKey="gst_payment_register">
      <GstPaymentRegisterBody />
    </ReportGate>
  );
}

type PaymentLine = Partial<GstPaymentRow> & Record<string, unknown>;

function GstPaymentRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const query = useGstPaymentRegister(reg.range, reg.enabled);
  const data = query.data;
  const columns: ReportTableColumn<PaymentLine>[] = [
    {
      key: 'number',
      header: t('gstRegisters.col.entry'),
      render: ({ id, data: r }) =>
        r.voucherId ? (
          <DrillLink to={`/accounting/vouchers/${r.voucherId}`} permission="accounting.view">
            {r.number ?? t('registers.noNumber')}
          </DrillLink>
        ) : (
          t(id === 'opening' ? 'gstRegisters.payments.opening' : 'gstRegisters.payments.closing')
        ),
    },
    { key: 'date', header: t('gstRegisters.col.date'), kind: 'date' },
    { key: 'kind', header: t('gstRegisters.col.type'), render: ({ data: r }) => (r.kind ? t(`gstRegisters.payments.${r.kind}`) : null) },
    { key: 'reference', header: t('gstRegisters.col.reference') },
    { key: 'narration', header: t('gstRegisters.col.details') },
    { key: 'creditUsed', header: t('gstRegisters.col.creditUsed'), kind: 'money' },
    { key: 'due', header: t('gstRegisters.col.due'), kind: 'money' },
    { key: 'paid', header: t('gstRegisters.col.paid'), kind: 'money' },
    { key: 'balance', header: t('gstRegisters.col.balance'), kind: 'signed_money' },
  ];
  return (
    <RegisterFrame reportKey="gst_payment_register" reg={reg} query={query} exportParams={{ ...reg.range }} summary={[]}>
      {data ? (
        data.rows.length === 0 && Number(data.opening) === 0 ? (
          <EmptyState title={t('gstRegisters.payments.empty')} description={t('gstRegisters.payments.emptyBody')} />
        ) : (
          <FadeIn className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">{t('gstRegisters.payments.hint')}</p>
            <ReportTable<PaymentLine>
              caption={t('items.gst_payment_register.title')}
              columns={columns}
              rows={[
                { id: 'opening', kind: 'subtotal', data: { balance: data.opening } },
                ...data.rows.map((r): ReportTableRow<PaymentLine> => ({ id: r.voucherId, kind: 'data', data: { ...r } })),
                { id: 'closing', kind: 'total', data: { ...data.totals, balance: data.closing } },
              ]}
            />
          </FadeIn>
        )
      ) : null}
    </RegisterFrame>
  );
}
