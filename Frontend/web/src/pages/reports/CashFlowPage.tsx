import type { ReportWarning } from '@books/shared';
import { Link } from 'react-router-dom';

import { ReportGate } from './ReportGate.js';
import { useReportUrl } from './useReportUrl.js';
import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useCashFlow } from '../../entities/report/index.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { ApiError } from '../../shared/api/client.js';
import { translateApiError, useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Button, Checkbox, Skeleton } from '../../shared/ui/index.js';
import { CashFlowStatement, isZero, statementAmount } from '../../widgets/cash-flow-statement/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const OWN_BANNERS = new Set(['REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP', 'REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER']);
const LINK_CLASS = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/reports/cash-flow` (T-1728 D1). */
export function CashFlowPage() {
  return (
    <ReportGate reportKey="cash_flow">
      <CashFlowBody />
    </ReportGate>
  );
}

function CashFlowBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const { params, update, flag, setFlag } = useReportUrl();
  const showZero = flag('showZero');
  const expandAll = params.get('all') === 'true';
  const toggled = new Set((params.get('x') ?? '').split(',').filter(Boolean));
  const onToggle = (id: string) =>
    update((next) => {
      const set = new Set((next.get('x') ?? '').split(',').filter(Boolean));
      if (set.has(id)) set.delete(id);
      else set.add(id);
      if (set.size === 0) next.delete('x');
      else next.set('x', [...set].join(','));
    }, false);
  const setExpandAll = (all: boolean) =>
    update((next) => {
      next.delete('x');
      if (all) next.set('all', 'true');
      else next.delete('all');
    }, false);

  const query = useCashFlow({ ...range, showZero });
  // A range the server refuses for a reason the user can fix shows on the picker, not as a blank page (D2).
  const rangeError =
    query.error instanceof ApiError && query.error.status >= 400 && query.error.status < 500 && query.error.reason?.startsWith('ACCOUNTING_RANGE')
      ? translateApiError(query.error)
      : undefined;
  const data = query.data;
  const warnings = data?.meta.warnings ?? [];
  const find = (code: string): ReportWarning | undefined => warnings.find((w) => w.code === code);
  const unclassified = find('REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP');
  const noNonCash = find('REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER');

  return (
    <ReportViewer
      reportKey="cash_flow"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={{ ...range, showZero }}
      summary={[
        { label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
        { label: t('export.summary.showZero'), value: showZero ? t('export.summary.yes') : t('export.summary.nonZeroOnly') },
      ]}
      warnings={warnings.filter((w) => !OWN_BANNERS.has(w.code))}
      isLoading={query.isLoading || settings.isLoading}
      error={rangeError ? undefined : (query.error ?? settings.error)}
      onRetry={() => void query.refetch()}
      filters={
        settings.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
            <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} error={rangeError} />
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={showZero} onChange={(e) => setFlag('showZero', e.target.checked)} />
                {t('pnl.showZero')}
              </label>
              <Button type="button" size="sm" variant="outline" onClick={() => setExpandAll(!expandAll)}>
                {expandAll ? t('statement.collapseAll') : t('statement.expandAll')}
              </Button>
            </div>
          </ReportFilterBar>
        )
      }
    >
      {data ? (
        <div className="flex flex-col gap-4">
          {!isZero(data.difference) ? (
            <Alert
              tone="danger"
              title={t('cashFlow.banner.notReconciled')}
              description={t('cashFlow.banner.difference', { amount: statementAmount(data.difference) })}
              data-testid="cash-flow-unreconciled"
            />
          ) : null}
          {unclassified ? (
            <Alert
              tone="warning"
              title={t('warnings.REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP', { names: unclassified.params?.names ?? '' })}
              description={
                <Link to="/masters/ledger-groups" className={LINK_CLASS}>
                  {t('cashFlow.banner.fixGroups')}
                </Link>
              }
            />
          ) : null}
          {noNonCash ? (
            <Alert
              tone="info"
              title={t('warnings.REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER')}
              description={
                <Link to="/masters/ledgers" className={LINK_CLASS}>
                  {t('cashFlow.banner.openLedgers')}
                </Link>
              }
              data-testid="cash-flow-no-noncash"
            />
          ) : null}
          <CashFlowStatement data={data} toggled={toggled} expandAll={expandAll} onToggle={onToggle} />
        </div>
      ) : null}
    </ReportViewer>
  );
}
