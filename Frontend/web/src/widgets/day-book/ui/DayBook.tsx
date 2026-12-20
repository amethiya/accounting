import { Link, useNavigate } from 'react-router-dom';

import { VoucherNumber, VoucherStatusBadge, VoucherTypeBadge, useDayBook } from '../../../entities/voucher/index.js';
import type { DayBookParams } from '../../../shared/api/accountingReports.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { ReportScroll } from '../../../shared/lib/ReportScroll.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { ReportErrorState, EmptyState, FadeIn, Pagination, Skeleton, cn } from '../../../shared/ui/index.js';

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
      <ReportScroll>
        <table className={`${REPORT_TABLE} min-w-[40rem]`}>
          <caption className="sr-only">{t('accounting:dayBook.caption')}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={`${REPORT_TH_STICKY} w-28 text-left`}>
                {t('accounting:dayBook.col.date')}
              </th>
              <th scope="col" className={`${REPORT_TH} text-left`}>
                {t('accounting:dayBook.col.particulars')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-36 text-right`}>
                {enumLabel(t, 'drCr', 'dr')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-36 text-right`}>
                {enumLabel(t, 'drCr', 'cr')}
              </th>
            </tr>
          </thead>
          {data.map((voucher) => {
            const voided = voucher.status === 'voided';
            return (
              <tbody key={voucher.id} className={cn('border-t border-border', voided && 'text-text-muted')}>
                <tr
                  className="cursor-pointer bg-surface-muted font-medium"
                  onClick={() => void navigate(`/accounting/vouchers/${voucher.id}`)}
                >
                  <td className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 tabular-nums">{formatDate(voucher.date)}</td>
                  <td colSpan={3} className="px-3 py-2">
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
                  </td>
                </tr>
                {voucher.lines.map((line) => (
                  <tr key={line.lineNo}>
                    <td className="sticky left-0 z-[1] bg-surface px-3 py-1" />
                    <td className={cn('px-3 py-1 pl-6', voided && 'line-through decoration-1')}>
                      {line.ledger.name}
                      {line.narration ? <span className="ml-2 text-xs text-text-subtle">{line.narration}</span> : null}
                    </td>
                    <td className={cn(REPORT_NUM, 'py-1', voided && 'line-through decoration-1')}>
                      {isPositiveMoney(line.debit) ? formatMoney(line.debit) : ''}
                    </td>
                    <td className={cn(REPORT_NUM, 'py-1', voided && 'line-through decoration-1')}>
                      {isPositiveMoney(line.credit) ? formatMoney(line.credit) : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
          <tfoot className={REPORT_TFOOT}>
            <tr>
              <th scope="row" colSpan={2} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left">
                {t('accounting:dayBook.totals')}
              </th>
              <td className={REPORT_NUM} data-testid="daybook-debit">
                {formatMoney(totals.debit)}
              </td>
              <td className={REPORT_NUM} data-testid="daybook-credit">
                {formatMoney(totals.credit)}
              </td>
            </tr>
          </tfoot>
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
