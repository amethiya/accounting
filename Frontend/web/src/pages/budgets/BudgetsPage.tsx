import { Target } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useBudgetList } from '../../entities/budget/index.js';
import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  ApiErrorState,
  Button,
  Can,
  Card,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../shared/ui/index.js';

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
    <Table maxHeight="none" className="min-w-[42rem]">
      <caption className="sr-only">{t('budgets:page.title')}</caption>
      <TableHeader>
        <tr>
          <TableColumn sticky="first">
            {t('budgets:form.name')}
          </TableColumn>
          <TableColumn>
            {t('budgets:form.year')}
          </TableColumn>
          <TableColumn>
            {t('budgets:form.scope')}
          </TableColumn>
          <TableColumn align="right">
            {t('budgets:list.income')}
          </TableColumn>
          <TableColumn align="right">
            {t('budgets:list.expense')}
          </TableColumn>
        </tr>
      </TableHeader>
      <TableBody>
        {budgets.map((b) => (
          <TableRow key={b.id}>
            <TableCell sticky="first" rowHeader>
              <Link to={`/budgets/${b.id}`} className={LINK_CLASS}>
                {b.name}
              </Link>
            </TableCell>
            <TableCell>{b.yearLabel}</TableCell>
            <TableCell className="text-text-muted">{b.costCentre?.name ?? t('budgets:wholeCompany')}</TableCell>
            <TableCell kind="money">{formatMoney(b.income)}</TableCell>
            <TableCell kind="money">{formatMoney(b.expense)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
