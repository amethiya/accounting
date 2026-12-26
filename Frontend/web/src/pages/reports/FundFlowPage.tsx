import type { FundFlowLine, FundFlowResponse, WorkingCapitalLine } from '@books/shared';
import { useMemo } from 'react';

import { RegisterFrame } from './RegisterFrame.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { useReportUrl } from './useReportUrl.js';
import { useFundFlow } from '../../entities/report/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Checkbox, FadeIn } from '../../shared/ui/index.js';
import { DrillLink } from '../../widgets/register-table/index.js';
import { ReportTable } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

/** `/reports/fund-flow` (T-6701): where long-term money came from, where it went, and what that did to working capital. */
export function FundFlowPage() {
  return (
    <ReportGate reportKey="fund_flow">
      <FundFlowBody />
    </ReportGate>
  );
}

type Line = Partial<WorkingCapitalLine> & { name: string; amount?: string } & Record<string, unknown>;

function useNameColumn(dateFrom: string, dateTo: string): ReportTableColumn<Line> {
  const { t } = useAppTranslation('reports');
  return useMemo(
    () => ({
      key: 'name',
      header: t('fundFlow.col.particulars'),
      render: (row) =>
        row.data.ledgerId ? (
          <DrillLink to={`/accounting/ledgers/${row.data.ledgerId}?dateFrom=${dateFrom}&dateTo=${dateTo}`} permission="reports.view" allOf={['accounting.view']}>
            {row.data.name}
          </DrillLink>
        ) : (
          row.data.name
        ),
    }),
    [t, dateFrom, dateTo],
  );
}

function Statement({ data, name }: { data: FundFlowResponse; name: ReportTableColumn<Line> }) {
  const { t } = useAppTranslation('reports');
  const lines = (prefix: string, rows: FundFlowLine[]): ReportTableRow<Line>[] =>
    rows.length === 0
      ? [{ id: `${prefix}-none`, kind: 'data', depth: 1, data: { name: t('fundFlow.none') } }]
      : rows.map((r) => ({ id: `${prefix}-${r.id}`, kind: 'data', depth: 1, data: { ...r, name: r.labelKey ? t(`fundFlow.line.${r.labelKey}`) : r.name } }));
  const block = (id: 'operations' | 'sources' | 'applications'): ReportTableRow<Line>[] => [
    { id, kind: 'group', data: { name: t(`fundFlow.${id}.title`) } },
    ...lines(id, data[id].rows),
    { id: `${id}-total`, kind: 'subtotal', data: { name: t(`fundFlow.${id}.total`), amount: data[id].total } },
  ];
  return (
    <ReportTable<Line>
      caption={t('items.fund_flow.title')}
      columns={[name, { key: 'amount', header: t('fundFlow.col.amount'), kind: 'signed_money' }]}
      rows={[...block('operations'), ...block('sources'), ...block('applications'), { id: 'net', kind: 'total', data: { name: t('fundFlow.net'), amount: data.net } }]}
    />
  );
}

function WorkingCapital({ data, name }: { data: FundFlowResponse; name: ReportTableColumn<Line> }) {
  const { t } = useAppTranslation('reports');
  const { rows, opening, closing, change } = data.workingCapital;
  const side = (key: 'asset' | 'liability'): ReportTableRow<Line>[] => [
    { id: key, kind: 'group', data: { name: t(`fundFlow.${key}`) } },
    ...rows.filter((r) => r.side === key).map((r): ReportTableRow<Line> => ({ id: r.id, kind: 'data', depth: 1, data: { ...r, name: r.labelKey ? t(`fundFlow.line.${r.labelKey}`) : r.name } })),
  ];
  return (
    <section aria-label={t('fundFlow.workingCapital')} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text">{t('fundFlow.workingCapital')}</h3>
      <p className="text-sm text-text-muted">{t('fundFlow.workingCapitalHint')}</p>
      <ReportTable<Line>
        caption={t('fundFlow.workingCapital')}
        columns={[
          name,
          { key: 'opening', header: t('fundFlow.col.opening'), kind: 'signed_money' },
          { key: 'closing', header: t('fundFlow.col.closing'), kind: 'signed_money' },
          { key: 'change', header: t('fundFlow.col.change'), kind: 'signed_money' },
        ]}
        rows={[...side('asset'), ...side('liability'), { id: 'total', kind: 'total', data: { name: t('fundFlow.workingCapital'), opening, closing, change } }]}
      />
    </section>
  );
}

function FundFlowBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const { flag, setFlag } = useReportUrl();
  const showZero = flag('showZero');
  const params = { ...reg.range, showZero };
  const query = useFundFlow(params, reg.enabled);
  const data = query.data;
  const name = useNameColumn(reg.range.dateFrom, reg.range.dateTo);

  return (
    <RegisterFrame
      reportKey="fund_flow"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('export.summary.showZero'), value: showZero ? t('export.summary.yes') : t('export.summary.nonZeroOnly') }]}
      filters={
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={showZero} onChange={(e) => setFlag('showZero', e.target.checked)} />
          {t('pnl.showZero')}
        </label>
      }
    >
      {data ? (
        <FadeIn className="flex flex-col gap-6">
          {data.balanced ? null : <Alert tone="danger" title={t('fundFlow.notBalanced', { amount: formatMoney(data.difference) })} />}
          <Statement data={data} name={name} />
          <WorkingCapital data={data} name={name} />
        </FadeIn>
      ) : null}
    </RegisterFrame>
  );
}
