import type { LedgerStatementResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { VoucherTypeBadge, useLedgerStatement } from '../../../entities/voucher/index.js';
import type { LedgerStatementParams } from '../../../shared/api/accountingReports.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatDrCr, formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import {
  EmptyState,
  FadeIn,
  Pagination,
  ReportErrorState,
  Skeleton,
  StatusChip,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableFooter,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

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
          <span className="text-xs font-medium text-text-muted">{t('accounting:ledgerStatement.ledger')}</span>
          <span className="truncate text-lg font-semibold text-text">{ledger.name}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
            {ledger.groupName}
            <StatusChip tone="neutral" dot={false}>
              {enumLabel(t, 'ledgerNature', ledger.nature)}
            </StatusChip>
          </span>
        </div>
        <div className="flex flex-col gap-1 sm:border-l sm:border-border sm:pl-4">
          <span className="text-xs font-medium text-text-muted">{t('accounting:ledgerStatement.opening')}</span>
          <span className="text-xl font-semibold tabular-nums text-text" data-testid="statement-opening">
            {balanceText(opening)}
          </span>
        </div>
        <div className="flex flex-col gap-1 sm:border-l sm:border-border sm:pl-4">
          <span className="text-xs font-medium text-text-muted">{t('accounting:ledgerStatement.closing')}</span>
          <span className="text-xl font-semibold tabular-nums text-text" data-testid="statement-closing">
            {balanceText(closing)}
          </span>
        </div>
      </div>

      {data.length === 0 && page === 1 ? (
        <EmptyState title={t('accounting:ledgerStatement.empty.title')} description={t('accounting:ledgerStatement.empty.body')} />
      ) : (
        <Table maxHeight="fit" className="min-w-[46rem]">
          <caption className="sr-only">{t('accounting:ledgerStatement.caption', { name: ledger.name })}</caption>
          <TableHeader>
            <tr>
              <TableColumn sticky="first" className="w-28">
                {t('accounting:dayBook.col.date')}
              </TableColumn>
              <TableColumn>
                {t('accounting:ledgerStatement.col.voucher')}
              </TableColumn>
              <TableColumn>
                {t('accounting:ledgerStatement.col.particulars')}
              </TableColumn>
              <TableColumn align="right" className="w-32">
                {enumLabel(t, 'drCr', 'dr')}
              </TableColumn>
              <TableColumn align="right" className="w-32">
                {enumLabel(t, 'drCr', 'cr')}
              </TableColumn>
              <TableColumn align="right" className="w-40">
                {t('accounting:ledgerStatement.col.balance')}
              </TableColumn>
            </tr>
          </TableHeader>
          <TableBody>
            <tr className="bg-surface-muted font-medium text-text-muted">
              <TableCell sticky="first" rowHeader colSpan={5} className="font-medium">
                {page === 1 ? t('accounting:ledgerStatement.openingRow') : t('accounting:ledgerStatement.broughtForward')}
              </TableCell>
              <TableCell kind="money" data-testid="statement-page-opening">
                {balanceText(pageOpening)}
              </TableCell>
            </tr>
            {data.map((row, index) => {
              const shown = row.counterLedgers.slice(0, 2).map((l) => l.name);
              const more = row.counterLedgerCount - shown.length;
              return (
                <TableRow key={`${row.voucherId}-${index}`}>
                  <TableCell sticky="first" kind="date">{formatDate(row.date)}</TableCell>
                  <TableCell>
                    <span className="flex flex-wrap items-center gap-2">
                      <Link to={`/accounting/vouchers/${row.voucherId}`} className={LINK_CLASS}>
                        {row.number ?? t('accounting:voucher.noNumber')}
                      </Link>
                      <VoucherTypeBadge type={row.type} />
                    </span>
                  </TableCell>
                  <TableCell>
                    <span>{shown.join(', ')}</span>
                    {more > 0 ? <span className="ml-1 text-text-muted">{t('accounting:ledgerStatement.more', { count: more })}</span> : null}
                    {row.narration ? <span className="block text-xs text-text-subtle">{row.narration}</span> : null}
                  </TableCell>
                  <TableCell kind="money">{isPositiveMoney(row.debit) ? formatMoney(row.debit) : ''}</TableCell>
                  <TableCell kind="money">{isPositiveMoney(row.credit) ? formatMoney(row.credit) : ''}</TableCell>
                  <TableCell kind="money" className="font-medium">{balanceText(row.balance)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <tr>
              <TableCell sticky="first" rowHeader colSpan={3}>
                {t('accounting:ledgerStatement.totals')}
              </TableCell>
              <TableCell kind="money">{formatMoney(totals.debit)}</TableCell>
              <TableCell kind="money">{formatMoney(totals.credit)}</TableCell>
              <TableCell kind="money">{balanceText(closing)}</TableCell>
            </tr>
          </TableFooter>
        </Table>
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
