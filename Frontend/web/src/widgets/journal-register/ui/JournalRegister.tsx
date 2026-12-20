import type { VoucherRegisterResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { VoucherNumber, VoucherStatusBadge, VoucherTypeBadge } from '../../../entities/voucher/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { ReportScroll } from '../../../shared/lib/ReportScroll.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { EmptyState, FadeIn, Pagination, cn } from '../../../shared/ui/index.js';

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export interface JournalRegisterProps {
  data: VoucherRegisterResponse;
  dateFrom: string;
  dateTo: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

/**
 * The journal (voucher) register (T-1722 D3): each voucher is a group row (date, number link, type, narration,
 * a chip when voided) followed by its lines (ledger link, debit, credit) and its own total; the grand total
 * closes the table. A voided voucher is struck through and, as the server computes it, left out of the totals.
 */
export function JournalRegister({ data, dateFrom, dateTo, onPageChange, onPageSizeChange }: JournalRegisterProps) {
  const { t } = useAppTranslation('reports');
  const rangeSearch = `?dateFrom=${dateFrom}&dateTo=${dateTo}`;

  if (data.data.length === 0) {
    return <EmptyState title={t('journalRegister.empty.title')} description={t('journalRegister.empty.body')} />;
  }

  return (
    <FadeIn className="flex flex-col gap-3" data-testid="journal-register">
      <ReportScroll>
        <table className={`${REPORT_TABLE} min-w-[36rem]`}>
          <caption className="sr-only">{t('journalRegister.caption')}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={`${REPORT_TH_STICKY} w-28 text-left`}>
                {t('cashBook.col.date')}
              </th>
              <th scope="col" className={`${REPORT_TH} text-left`}>
                {t('journalRegister.col.particulars')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-36 text-right`}>
                {t('journalRegister.col.debit')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-36 text-right`}>
                {t('journalRegister.col.credit')}
              </th>
            </tr>
          </thead>
          {data.data.map((v) => {
            const voided = v.status === 'voided';
            return (
              <tbody key={v.voucherId} className={cn('border-t border-border', voided && 'text-text-muted')}>
                <tr className="bg-surface-muted font-medium">
                  <td className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 tabular-nums">{formatDate(v.date)}</td>
                  <td colSpan={3} className="px-3 py-2">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link to={`/accounting/vouchers/${v.voucherId}`} className={LINK_CLASS}>
                        <VoucherNumber number={v.number} />
                      </Link>
                      <VoucherTypeBadge type={v.type} />
                      {voided ? <VoucherStatusBadge status="voided" /> : null}
                      {v.narration ? <span className="font-normal text-text-muted">{v.narration}</span> : null}
                    </span>
                  </td>
                </tr>
                {v.lines.map((line, i) => (
                  <tr key={`${line.ledgerId}-${i}`}>
                    <td className="sticky left-0 z-[1] bg-surface px-3 py-1" />
                    <td className={cn('px-3 py-1 pl-6', voided && 'line-through decoration-1')}>
                      <Link to={`/accounting/ledgers/${line.ledgerId}${rangeSearch}`} className={LINK_CLASS}>
                        {line.ledgerName}
                      </Link>
                    </td>
                    <td className={cn(REPORT_NUM, 'py-1', voided && 'line-through decoration-1')}>{isPositiveMoney(line.debit) ? formatMoney(line.debit) : ''}</td>
                    <td className={cn(REPORT_NUM, 'py-1', voided && 'line-through decoration-1')}>{isPositiveMoney(line.credit) ? formatMoney(line.credit) : ''}</td>
                  </tr>
                ))}
                <tr className="text-sm text-text-muted">
                  <td className="sticky left-0 z-[1] bg-surface px-3 py-1" />
                  <td className="px-3 py-1 pl-6 text-right italic">{t('journalRegister.voucherTotal')}</td>
                  <td className={cn(REPORT_NUM, 'py-1 font-medium')}>{formatMoney(v.total)}</td>
                  <td className={cn(REPORT_NUM, 'py-1 font-medium')}>{formatMoney(v.total)}</td>
                </tr>
              </tbody>
            );
          })}
          <tfoot className={REPORT_TFOOT}>
            <tr>
              <th scope="row" colSpan={2} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left">
                {t('journalRegister.grandTotal', { count: data.totals.count })}
              </th>
              <td className={REPORT_NUM} data-testid="journal-debit">
                {formatMoney(data.totals.debit)}
              </td>
              <td className={REPORT_NUM} data-testid="journal-credit">
                {formatMoney(data.totals.credit)}
              </td>
            </tr>
          </tfoot>
        </table>
      </ReportScroll>
      <Pagination
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        totalPages={data.totalPages}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </FadeIn>
  );
}
