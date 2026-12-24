import { Link, useNavigate } from 'react-router-dom';

import { VoucherNumber, VoucherStatusBadge, VoucherTypeBadge, useDayBook } from '../../../entities/voucher/index.js';
import type { DayBookParams } from '../../../shared/api/accountingReports.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import {
  cn,
  EmptyState,
  FadeIn,
  Pagination,
  ReportErrorState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableFooter,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

export interface DayBookProps {
  params: DayBookParams;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Every voucher in the range with its lines, a debit and credit total at the foot, and drill-down
 * to the voucher. A voided voucher is included only when asked for, marked, and left out of the
 * totals by the server. Scrolls sideways inside its card on a phone, with the date column pinned.
 */
export function DayBook({ params, onPageChange, onPageSizeChange }: DayBookProps) {
  const { t } = useAccountingTranslation();
  const navigate = useNavigate();
  const query = useDayBook(params);

  if (query.error) {
    return <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:dayBook.what')} />;
  }
  if (query.isLoading || !query.data) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const { data, totals, page, pageSize, total, totalPages } = query.data;
  if (data.length === 0) {
    return <EmptyState title={t('accounting:dayBook.empty.title')} description={t('accounting:dayBook.empty.body')} />;
  }

  return (
    <FadeIn className="flex flex-col gap-3">
      <Table maxHeight="fit" className="min-w-[40rem]">
        <caption className="sr-only">{t('accounting:dayBook.caption')}</caption>
        <TableHeader>
          <tr>
            <TableColumn sticky="first" className="w-28">
              {t('accounting:dayBook.col.date')}
            </TableColumn>
            <TableColumn>
              {t('accounting:dayBook.col.particulars')}
            </TableColumn>
            <TableColumn align="right" className="w-36">
              {enumLabel(t, 'drCr', 'dr')}
            </TableColumn>
            <TableColumn align="right" className="w-36">
              {enumLabel(t, 'drCr', 'cr')}
            </TableColumn>
          </tr>
        </TableHeader>
        {data.map((voucher) => {
          const voided = voucher.status === 'voided';
          return (
            <TableBody key={voucher.id} className={cn(voided && 'text-text-muted')}>
              <tr onClick={() => void navigate(`/accounting/vouchers/${voucher.id}`)} className="cursor-pointer bg-surface-muted font-medium">
                <TableCell sticky="first" kind="date">{formatDate(voucher.date)}</TableCell>
                <TableCell colSpan={3}>
                  <span className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/accounting/vouchers/${voucher.id}`}
                      className={LINK_CLASS}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <VoucherNumber number={voucher.number} />
                    </Link>
                    <VoucherTypeBadge type={voucher.type} />
                    {voucher.status !== 'posted' ? <VoucherStatusBadge status={voucher.status} /> : null}
                    {voucher.narration ? <span className="text-text-muted">{voucher.narration}</span> : null}
                  </span>
                </TableCell>
              </tr>
              {voucher.lines.map((line) => (
                <TableRow key={line.lineNo}>
                  <TableCell sticky="first" />
                  <TableCell className={cn('pl-6', voided && 'line-through decoration-1')}>
                    {line.ledger.name}
                    {line.narration ? <span className="ml-2 text-xs text-text-subtle">{line.narration}</span> : null}
                  </TableCell>
                  <TableCell kind="money" className={cn(voided && 'line-through decoration-1')}>
                    {isPositiveMoney(line.debit) ? formatMoney(line.debit) : ''}
                  </TableCell>
                  <TableCell kind="money" className={cn(voided && 'line-through decoration-1')}>
                    {isPositiveMoney(line.credit) ? formatMoney(line.credit) : ''}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          );
        })}
        <TableFooter>
          <tr>
            <TableCell sticky="first" rowHeader colSpan={2}>
              {t('accounting:dayBook.totals')}
            </TableCell>
            <TableCell kind="money" data-testid="daybook-debit">
              {formatMoney(totals.debit)}
            </TableCell>
            <TableCell kind="money" data-testid="daybook-credit">
              {formatMoney(totals.credit)}
            </TableCell>
          </tr>
        </TableFooter>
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
