import { TRADING_REPORT_ROWS } from '@books/shared';
import type { TradingReport, TradingReportRow } from '@books/shared';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { getTradingReport } from '../../shared/api/trading-accounts.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useTradingAccountsTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, PlainTable, Skeleton, col } from '../../shared/ui/index.js';

type RowId = TradingReportRow | 'grossProfit' | 'percent';
type Figures = Pick<TradingReport['columns'][number], 'amounts' | 'grossProfit' | 'percent'>;

function figure(row: RowId, f: Figures): string {
  if (row === 'percent') return f.percent === null ? '—' : `${f.percent}%`;
  return formatMoney(row === 'grossProfit' ? f.grossProfit : f.amounts[row] ?? '0');
}

/** `/trading-accounts/report`: the trading account of each line of business, side by side. */
export function TradingReportPage() {
  const { t } = useTradingAccountsTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const query = useModuleQuery(['trading-accounts', 'report', range], (signal) => getTradingReport(range, signal), !settings.isLoading);
  if (settings.isLoading) return <Skeleton className="h-64 w-full" />;
  const report = query.data;
  const strong = (row: RowId, text: string) => (row === 'grossProfit' ? <strong>{text}</strong> : text);
  return (
    <div className="flex flex-col gap-4">
      <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tradingAccounts:tab.report')} />
      ) : (
        <>
          <p className="text-sm text-text-muted">{t(report && report.columns.every((c) => c.id === null) ? 'tradingAccounts:report.noLines' : 'tradingAccounts:report.hint')}</p>
          {report && report.costMissingCount > 0 ? <Alert tone="warning" title={t('tradingAccounts:report.costMissing', { count: report.costMissingCount })} /> : null}
          <PlainTable<{ id: RowId }>
            tableId="trading-accounts.report"
            loading={query.isLoading}
            rows={report ? [...TRADING_REPORT_ROWS, 'grossProfit' as const, 'percent' as const].map((id) => ({ id })) : []}
            emptyTitle={t('tradingAccounts:line.emptyTitle')}
            columns={[
              col('particulars', t('tradingAccounts:report.particulars'), (r) => strong(r.id, t(`tradingAccounts:row.${r.id}`)), { mobile: 'title' }),
              ...(report?.columns ?? []).map((c) => col<{ id: RowId }>(c.id ?? 'none', c.name ?? t('tradingAccounts:report.none'), (r) => strong(r.id, figure(r.id, c)), { kind: 'money' })),
              ...(report ? [col<{ id: RowId }>('total', t('tradingAccounts:report.total'), (r) => strong(r.id, figure(r.id, report.total)), { kind: 'money' })] : []),
            ]}
          />
        </>
      )}
    </div>
  );
}
