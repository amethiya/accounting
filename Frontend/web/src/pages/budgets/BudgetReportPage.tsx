import type { BudgetFigures, BudgetReportView } from '@books/shared';
import { Target } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { monthLabel, useBudgetReport } from '../../entities/budget/index.js';
import { DeleteBudgetDialog } from '../../features/delete-budget/index.js';
import { monthsOfYear } from '../../features/upsert-budget/index.js';
import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { absMoney, compareMoney, formatMoney, formatMoneyCompact } from '../../shared/lib/money.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD, REPORT_WRAP } from '../../shared/lib/reportTable.js';
import { ApiErrorState, BarChart, Button, Can, ChartCard, EmptyState, FormField, PageHeader, Select, Skeleton, StatCard } from '../../shared/ui/index.js';

const COLUMNS = ['budget', 'actual', 'variance', 'used'] as const;
const NATURES = ['income', 'expense'] as const;

/** Positive is good for both kinds, so the wording and the colour follow the sign, never colour alone. */
function Variance({ value }: { value: string }) {
  const { t } = useBudgetsTranslation();
  const sign = compareMoney(value, '0.00');
  if (sign === 0) return <span className="text-text-muted">{t('budgets:report.onBudget')}</span>;
  return (
    <span className={sign > 0 ? 'text-success' : 'text-danger'}>
      {t(sign > 0 ? 'budgets:report.better' : 'budgets:report.worse', { amount: formatMoney(absMoney(value)) })}
    </span>
  );
}

function FigureCells({ figures }: { figures: BudgetFigures }) {
  return (
    <>
      <td className={REPORT_NUM}>{formatMoney(figures.budget)}</td>
      <td className={REPORT_NUM}>{formatMoney(figures.actual)}</td>
      <td className={REPORT_NUM}>
        <Variance value={figures.variance} />
      </td>
      <td className={REPORT_NUM}>{figures.usedPercent === null ? '—' : `${figures.usedPercent}%`}</td>
    </>
  );
}

/** `/budgets/:id` (M21): budget against what was posted, for whole months of the budget's year. The months live in the URL. */
export function BudgetReportPage() {
  const { t, i18n } = useBudgetsTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const from = params.get('from') ?? undefined;
  const to = params.get('to') ?? undefined;
  const query = useBudgetReport(id, { ...(from ? { from } : {}), ...(to ? { to } : {}) });

  if (query.isPending) return <Skeleton className="h-64 w-full" />;
  if (query.isError) {
    return <ApiErrorState error={query.error} onRetry={() => (from || to ? setParams({}) : void query.refetch())} what={t('budgets:report.what')} />;
  }
  const data = query.data;
  const months = monthsOfYear(data.budget.yearStart);
  const monthOptions = months.map((m) => ({ value: m, label: monthLabel(m, i18n.language) }));
  const setRange = (nextFrom: string, nextTo: string) => setParams({ from: nextFrom, to: nextTo });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Target}
        title={data.budget.name}
        description={`${data.budget.yearLabel} · ${data.budget.costCentre?.name ?? t('budgets:wholeCompany')}`}
        breadcrumbs={
          <Link to="/budgets" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            {t('budgets:page.title')}
          </Link>
        }
        secondaryActions={
          <Can permission="budgets.delete">
            <Button type="button" variant="ghost" onClick={() => setDeleteOpen(true)}>
              {t('budgets:delete.action')}
            </Button>
          </Can>
        }
        primaryAction={
          <Can permission="budgets.edit">
            <Button asChild variant="secondary">
              <Link to={`/budgets/${id}/edit`}>{t('common:actions.edit')}</Link>
            </Button>
          </Can>
        }
      />
      <div className="flex flex-wrap gap-4">
        <FormField label={t('budgets:report.from')} className="w-40">
          <Select options={monthOptions} value={data.from} onValueChange={(v) => setRange(v, v > data.to ? v : data.to)} />
        </FormField>
        <FormField label={t('budgets:report.to')} className="w-40">
          <Select options={monthOptions} value={data.to} onValueChange={(v) => setRange(v < data.from ? v : data.from, v)} />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {NATURES.map((nature) => (
          <StatCard
            key={nature}
            label={t(`budgets:report.actual.${nature}`)}
            value={formatMoney(data[nature].actual)}
            description={t('budgets:report.ofBudget', { amount: formatMoney(data[nature].budget) })}
            footer={<Variance value={data[nature].variance} />}
          />
        ))}
      </div>
      <SpendingChart data={data} />
      <ReportTable data={data} />
      <DeleteBudgetDialog budget={data.budget} open={deleteOpen} onOpenChange={setDeleteOpen} onDeleted={() => void navigate('/budgets')} />
    </div>
  );
}

function SpendingChart({ data }: { data: BudgetReportView }) {
  const { t, i18n } = useBudgetsTranslation();
  // The chart needs numbers for its bar heights only; every figure shown as text stays a string.
  const points = data.months.map((m) => ({ label: monthLabel(m.month, i18n.language), budget: Number(m.expenseBudget), actual: Number(m.expenseActual) }));
  return (
    <ChartCard title={t('budgets:report.chart.title')} description={t('budgets:report.chart.description')} height={260}>
      <div className="h-full overflow-x-auto">
        <div className="h-full min-w-[480px]">
          <BarChart
            data={points}
            categoryKey="label"
            categoryLabel={t('budgets:report.chart.month')}
            series={[
              { key: 'budget', label: t('budgets:col.budget') },
              { key: 'actual', label: t('budgets:col.actual') },
            ]}
            valueFormatter={(value) => formatMoneyCompact(value.toFixed(2), i18n.language)}
            ariaLabel={t('budgets:report.chart.title')}
          />
        </div>
      </div>
    </ChartCard>
  );
}

function ReportTable({ data }: { data: BudgetReportView }) {
  const { t } = useBudgetsTranslation();
  if (data.rows.length === 0) return <EmptyState title={t('budgets:report.empty')} />;
  return (
    <div className={REPORT_WRAP}>
      <table className={`${REPORT_TABLE} min-w-[46rem]`}>
        <caption className="sr-only">{t('budgets:report.caption')}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={`${REPORT_TH_STICKY} min-w-52 text-left`}>
              {t('budgets:col.ledger')}
            </th>
            {COLUMNS.map((col) => (
              <th key={col} scope="col" className={`${REPORT_TH} text-right`}>
                {t(`budgets:col.${col}`)}
              </th>
            ))}
          </tr>
        </thead>
        {NATURES.map((nature) => {
          const rows = data.rows.filter((r) => r.ledger.nature === nature);
          return rows.length === 0 ? null : (
            <tbody key={nature}>
              <tr className="border-t border-border bg-surface-muted">
                <th scope="rowgroup" colSpan={5} className="px-3 py-2 text-left font-semibold">
                  {t(`budgets:nature.${nature}`)}
                </th>
              </tr>
              {rows.map((r) => (
                <tr key={r.ledger.id} className={REPORT_ROW}>
                  <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left font-normal">
                    {r.ledger.name}
                    {r.budgeted ? null : <span className="block text-xs text-text-subtle">{t('budgets:report.notBudgeted')}</span>}
                  </th>
                  <FigureCells figures={r} />
                </tr>
              ))}
              <tr className="border-t border-border-strong font-semibold">
                <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left">
                  {t(`budgets:report.total.${nature}`)}
                </th>
                <FigureCells figures={data[nature]} />
              </tr>
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
