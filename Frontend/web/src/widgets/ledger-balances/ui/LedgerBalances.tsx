import { Link } from 'react-router-dom';

import { useLedgerBalances } from '../../../entities/voucher/index.js';
import type { LedgerBalancesParams } from '../../../shared/api/accountingReports.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatDrCr } from '../../../shared/lib/money.js';
import { ReportScroll } from '../../../shared/lib/ReportScroll.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { Badge, EmptyState, FadeIn, Pagination, ReportErrorState, Skeleton } from '../../../shared/ui/index.js';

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
      <ReportScroll>
        <table className={`${REPORT_TABLE} min-w-[34rem]`}>
          <caption className="sr-only">{t('accounting:ledgers.caption', { date: formatDate(params.asOf) })}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={`${REPORT_TH_STICKY} text-left`}>
                {t('accounting:trialBalance.col.ledger')}
              </th>
              <th scope="col" className={`${REPORT_TH} text-left`}>
                {t('accounting:trialBalance.col.group')}
              </th>
              <th scope="col" className={`${REPORT_TH} text-left`}>
                {t('accounting:ledgers.col.nature')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-44 text-right`}>
                {t('accounting:ledgers.col.balance')}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.ledgerId} className={REPORT_ROW}>
                <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left font-normal">
                  <Link
                    to={`/accounting/ledgers/${row.ledgerId}?dateFrom=${statementFrom}&dateTo=${params.asOf}`}
                    className={LINK_CLASS}
                  >
                    {row.name}
                  </Link>
                </th>
                <td className="px-3 py-2 text-text-muted">{row.groupName}</td>
                <td className="px-3 py-2">
                  <Badge variant="neutral">{enumLabel(t, 'ledgerNature', row.nature)}</Badge>
                </td>
                <td className={`${REPORT_NUM} font-medium`}>{formatDrCr(row.balance.amount, row.balance.side)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ReportScroll>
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
