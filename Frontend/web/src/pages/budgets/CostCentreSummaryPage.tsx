import type { CostCentreReportView } from '@books/shared';
import { Link } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useCostCentreSummary } from '../../entities/budget/index.js';
import { ReportFilterBar, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD, REPORT_WRAP } from '../../shared/lib/reportTable.js';
import { ApiErrorState, Button, EmptyState, Skeleton } from '../../shared/ui/index.js';

const COLUMNS = ['income', 'expense', 'net'] as const;

/** `/budgets/cost-centres` (M21): income, spending and what is left per cost centre for any range. */
export function CostCentreSummaryPage() {
  const { t } = useBudgetsTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const query = useCostCentreSummary(range);

  return (
    <div className="flex flex-col gap-4">
      <ReportFilterBar summary={`${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}`}>
        <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
        <Button asChild variant="secondary" size="sm">
          <Link to="/masters/cost-centres">{t('budgets:centres.manage')}</Link>
        </Button>
      </ReportFilterBar>
      {query.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('budgets:centres.what')} />
      ) : query.data.rows.some((r) => r.costCentre) ? (
        <CentreTable data={query.data} />
      ) : (
        <EmptyState title={t('budgets:centres.empty.title')} description={t('budgets:centres.empty.body')} />
      )}
    </div>
  );
}

function CentreTable({ data }: { data: CostCentreReportView }) {
  const { t } = useBudgetsTranslation();
  return (
    <div className={REPORT_WRAP}>
      <table className={`${REPORT_TABLE} min-w-[34rem]`}>
        <caption className="sr-only">{t('budgets:centres.what')}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={`${REPORT_TH_STICKY} text-left`}>
              {t('budgets:centres.name')}
            </th>
            {COLUMNS.map((col) => (
              <th key={col} scope="col" className={`${REPORT_TH} text-right`}>
                {t(`budgets:centres.${col}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.costCentre?.id ?? 'none'} className={REPORT_ROW}>
              <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left font-normal">
                {r.costCentre?.name ?? <span className="text-text-muted">{t('budgets:centres.none')}</span>}
              </th>
              <td className={REPORT_NUM}>{formatMoney(r.income)}</td>
              <td className={REPORT_NUM}>{formatMoney(r.expense)}</td>
              <td className={REPORT_NUM}>{formatMoney(r.net)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className={REPORT_TFOOT}>
          <tr>
            <th scope="row" className="sticky left-0 bg-surface-muted px-3 py-2 text-left">
              {t('budgets:col.total')}
            </th>
            <td className={REPORT_NUM}>{formatMoney(data.total.income)}</td>
            <td className={REPORT_NUM}>{formatMoney(data.total.expense)}</td>
            <td className={REPORT_NUM}>{formatMoney(data.total.net)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
