import type { LedgerStatementResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { VoucherTypeBadge, useLedgerStatement } from '../../../entities/voucher/index.js';
import type { LedgerStatementParams } from '../../../shared/api/accountingReports.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatDrCr, formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { ReportScroll } from '../../../shared/lib/ReportScroll.js';
import { REPORT_BALANCE_ROW, REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { ReportErrorState, EmptyState, FadeIn, Pagination, Skeleton, StatusChip } from '../../../shared/ui/index.js';

export interface LedgerStatementProps {
  ledgerId: string;
  params: LedgerStatementParams;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

type Balance = LedgerStatementResponse['opening'];

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function balanceText(balance: Balance): string {
  return formatDrCr(balance.amount, balance.side);
}

/**
 * A ledger's statement: opening, every entry with its running balance, totals and closing. The
 * balance column continues across pages (each page starts from `pageOpening`). "Particulars"
 * names the counter ledger, or the first two and a count when there are more.
 */
export function LedgerStatement({ ledgerId, params, onPageChange, onPageSizeChange }: LedgerStatementProps) {
  const { t } = useAccountingTranslation();
  const query = useLedgerStatement(ledgerId, params);

  if (query.error) {
    return <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:ledgerStatement.what')} />;
  }
  if (query.isLoading || !query.data) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const { ledger, data, opening, closing, totals, pageOpening, page, pageSize, total, totalPages } = query.data;

  return (
    <FadeIn className="flex flex-col gap-3">
      <div className="grid gap-4 rounded-lg border border-border bg-surface p-5 shadow-card sm:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('accounting:ledgerStatement.ledger')}</span>
          <span className="truncate text-lg font-semibold text-text">{ledger.name}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
            {ledger.groupName}
            <StatusChip tone="neutral" dot={false}>
              {enumLabel(t, 'ledgerNature', ledger.nature)}
            </StatusChip>
          </span>
        </div>
        <div className="flex flex-col gap-1 sm:border-l sm:border-border sm:pl-4">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('accounting:ledgerStatement.opening')}</span>
          <span className="text-xl font-semibold tabular-nums text-text" data-testid="statement-opening">
            {balanceText(opening)}
          </span>
        </div>
        <div className="flex flex-col gap-1 sm:border-l sm:border-border sm:pl-4">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('accounting:ledgerStatement.closing')}</span>
          <span className="text-xl font-semibold tabular-nums text-text" data-testid="statement-closing">
            {balanceText(closing)}
          </span>
        </div>
      </div>

      {data.length === 0 && page === 1 ? (
        <EmptyState title={t('accounting:ledgerStatement.empty.title')} description={t('accounting:ledgerStatement.empty.body')} />
      ) : (
        <ReportScroll>
          <table className={`${REPORT_TABLE} min-w-[46rem]`}>
            <caption className="sr-only">{t('accounting:ledgerStatement.caption', { name: ledger.name })}</caption>
            <thead className={REPORT_THEAD}>
              <tr>
                <th scope="col" className={`${REPORT_TH_STICKY} w-28 text-left`}>
                  {t('accounting:dayBook.col.date')}
                </th>
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('accounting:ledgerStatement.col.voucher')}
                </th>
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('accounting:ledgerStatement.col.particulars')}
                </th>
                <th scope="col" className={`${REPORT_TH} w-32 text-right`}>
                  {enumLabel(t, 'drCr', 'dr')}
                </th>
                <th scope="col" className={`${REPORT_TH} w-32 text-right`}>
                  {enumLabel(t, 'drCr', 'cr')}
                </th>
                <th scope="col" className={`${REPORT_TH} w-40 text-right`}>
                  {t('accounting:ledgerStatement.col.balance')}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className={`${REPORT_BALANCE_ROW} text-text-muted`}>
                <th scope="row" colSpan={5} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left font-medium">
                  {page === 1 ? t('accounting:ledgerStatement.openingRow') : t('accounting:ledgerStatement.broughtForward')}
                </th>
                <td className={REPORT_NUM} data-testid="statement-page-opening">
                  {balanceText(pageOpening)}
                </td>
              </tr>
              {data.map((row, index) => {
                const shown = row.counterLedgers.slice(0, 2).map((l) => l.name);
                const more = row.counterLedgerCount - shown.length;
                return (
                  <tr key={`${row.voucherId}-${index}`} className={REPORT_ROW}>
                    <td className="sticky left-0 z-[1] bg-surface px-3 py-2 tabular-nums">{formatDate(row.date)}</td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <Link to={`/accounting/vouchers/${row.voucherId}`} className={LINK_CLASS}>
                          {row.number ?? t('accounting:voucher.noNumber')}
                        </Link>
                        <VoucherTypeBadge type={row.type} />
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span>{shown.join(', ')}</span>
                      {more > 0 ? <span className="ml-1 text-text-muted">{t('accounting:ledgerStatement.more', { count: more })}</span> : null}
                      {row.narration ? <span className="block text-xs text-text-subtle">{row.narration}</span> : null}
                    </td>
                    <td className={REPORT_NUM}>{isPositiveMoney(row.debit) ? formatMoney(row.debit) : ''}</td>
                    <td className={REPORT_NUM}>{isPositiveMoney(row.credit) ? formatMoney(row.credit) : ''}</td>
                    <td className={`${REPORT_NUM} font-medium`}>{balanceText(row.balance)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className={REPORT_TFOOT}>
              <tr>
                <th scope="row" colSpan={3} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left">
                  {t('accounting:ledgerStatement.totals')}
                </th>
                <td className={REPORT_NUM}>{formatMoney(totals.debit)}</td>
                <td className={REPORT_NUM}>{formatMoney(totals.credit)}</td>
                <td className={REPORT_NUM}>{balanceText(closing)}</td>
              </tr>
            </tfoot>
          </table>
        </ReportScroll>
      )}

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
