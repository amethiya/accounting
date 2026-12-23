import { Link } from 'react-router-dom';

import { useLedgerBalances } from '../../../entities/voucher/index.js';
import type { LedgerBalancesParams } from '../../../shared/api/accountingReports.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatDrCr } from '../../../shared/lib/money.js';
import {
  Badge,
  EmptyState,
  FadeIn,
  Pagination,
  ReportErrorState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

export interface LedgerBalancesProps {
  params: LedgerBalancesParams;
  /** The `dateFrom` a statement link opens with (the start of the financial year of `asOf`). */
  statementFrom: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Every ledger with its balance as of a date; a row leads to that ledger's statement for the financial year so far. */
export function LedgerBalances({ params, statementFrom, onPageChange, onPageSizeChange }: LedgerBalancesProps) {
  const { t } = useAccountingTranslation();
  const query = useLedgerBalances(params);

  if (query.error) {
    return <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:ledgers.what')} />;
  }
  if (query.isLoading || !query.data) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const { data, page, pageSize, total, totalPages } = query.data;
  if (data.length === 0) {
    return <EmptyState title={t('accounting:ledgers.empty.title')} description={t('accounting:ledgers.empty.body')} />;
  }

  return (
    <FadeIn className="flex flex-col gap-3">
      <Table maxHeight="fit" className="min-w-[34rem]">
        <caption className="sr-only">{t('accounting:ledgers.caption', { date: formatDate(params.asOf) })}</caption>
        <TableHeader>
          <tr>
            <TableColumn sticky="first">
              {t('accounting:trialBalance.col.ledger')}
            </TableColumn>
            <TableColumn>
              {t('accounting:trialBalance.col.group')}
            </TableColumn>
            <TableColumn>
              {t('accounting:ledgers.col.nature')}
            </TableColumn>
            <TableColumn align="right" className="w-44">
              {t('accounting:ledgers.col.balance')}
            </TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          {data.map((row) => (
            <TableRow key={row.ledgerId}>
              <TableCell sticky="first" rowHeader>
                <Link
                  to={`/accounting/ledgers/${row.ledgerId}?dateFrom=${statementFrom}&dateTo=${params.asOf}`}
                  className={LINK_CLASS}
                >
                  {row.name}
                </Link>
              </TableCell>
              <TableCell className="text-text-muted">{row.groupName}</TableCell>
              <TableCell>
                <Badge variant="neutral">{enumLabel(t, 'ledgerNature', row.nature)}</Badge>
              </TableCell>
              <TableCell kind="money" className="font-medium">{formatDrCr(row.balance.amount, row.balance.side)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        totalPages={totalPages}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </FadeIn>
  );
}
