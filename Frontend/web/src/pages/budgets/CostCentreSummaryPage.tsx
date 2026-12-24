import type { CostCentreReportView } from '@books/shared';
import { Link } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useCostCentreSummary } from '../../entities/budget/index.js';
import { ReportFilterBar, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  ApiErrorState,
  Button,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableFooter,
  TableHeader,
  TableRow,
} from '../../shared/ui/index.js';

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
    <Table maxHeight="none" className="min-w-[34rem]">
      <caption className="sr-only">{t('budgets:centres.what')}</caption>
      <TableHeader>
        <tr>
          <TableColumn sticky="first">
            {t('budgets:centres.name')}
          </TableColumn>
          {COLUMNS.map((col) => (
            <TableColumn key={col} align="right">
              {t(`budgets:centres.${col}`)}
            </TableColumn>
          ))}
        </tr>
      </TableHeader>
      <TableBody>
        {data.rows.map((r) => (
          <TableRow key={r.costCentre?.id ?? 'none'}>
            <TableCell sticky="first" rowHeader>
              {r.costCentre?.name ?? <span className="text-text-muted">{t('budgets:centres.none')}</span>}
            </TableCell>
            <TableCell kind="money">{formatMoney(r.income)}</TableCell>
            <TableCell kind="money">{formatMoney(r.expense)}</TableCell>
            <TableCell kind="money">{formatMoney(r.net)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <tr>
          <TableCell sticky="first" rowHeader>
            {t('budgets:col.total')}
          </TableCell>
          <TableCell kind="money">{formatMoney(data.total.income)}</TableCell>
          <TableCell kind="money">{formatMoney(data.total.expense)}</TableCell>
          <TableCell kind="money">{formatMoney(data.total.net)}</TableCell>
        </tr>
      </TableFooter>
    </Table>
  );
}
