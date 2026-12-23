import { Target } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useBudgetList } from '../../entities/budget/index.js';
import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD, REPORT_WRAP } from '../../shared/lib/reportTable.js';
import { ApiErrorState, Button, Can, Card, EmptyState, Skeleton } from '../../shared/ui/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/budgets`: every budget with its planned totals; the name opens budget against actual. */
export function BudgetsPage() {
  const { t } = useBudgetsTranslation();
  const query = useBudgetList();
  if (query.isPending) return <Skeleton className="h-40 w-full" />;
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('budgets:list.what')} />;
  const { budgets } = query.data;
  if (budgets.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Target}
          title={t('budgets:list.empty.title')}
          description={t('budgets:list.empty.body')}
          action={
            <Can permission="budgets.create">
              <Button asChild>
                <Link to="/budgets/new">{t('budgets:list.new')}</Link>
              </Button>
            </Can>
          }
        />
      </Card>
    );
  }
  return (
    <div className={REPORT_WRAP}>
      <table className={`${REPORT_TABLE} min-w-[42rem]`}>
        <caption className="sr-only">{t('budgets:page.title')}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={`${REPORT_TH_STICKY} text-left`}>
              {t('budgets:form.name')}
            </th>
            <th scope="col" className={`${REPORT_TH} text-left`}>
              {t('budgets:form.year')}
            </th>
            <th scope="col" className={`${REPORT_TH} text-left`}>
              {t('budgets:form.scope')}
            </th>
            <th scope="col" className={`${REPORT_TH} text-right`}>
              {t('budgets:list.income')}
            </th>
            <th scope="col" className={`${REPORT_TH} text-right`}>
              {t('budgets:list.expense')}
            </th>
          </tr>
        </thead>
        <tbody>
          {budgets.map((b) => (
            <tr key={b.id} className={REPORT_ROW}>
              <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left font-normal">
                <Link to={`/budgets/${b.id}`} className={LINK_CLASS}>
                  {b.name}
                </Link>
              </th>
              <td className="px-3 py-2">{b.yearLabel}</td>
              <td className="px-3 py-2 text-text-muted">{b.costCentre?.name ?? t('budgets:wholeCompany')}</td>
              <td className={REPORT_NUM}>{formatMoney(b.income)}</td>
              <td className={REPORT_NUM}>{formatMoney(b.expense)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
