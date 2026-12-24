import type { VoucherRegisterResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { VoucherNumber, VoucherStatusBadge, VoucherTypeBadge } from '../../../entities/voucher/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import {
  cn,
  EmptyState,
  FadeIn,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableFooter,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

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
      <Table maxHeight="fit" className="min-w-[36rem]">
        <caption className="sr-only">{t('journalRegister.caption')}</caption>
        <TableHeader>
          <tr>
            <TableColumn sticky="first" className="w-28">
              {t('cashBook.col.date')}
            </TableColumn>
            <TableColumn>
              {t('journalRegister.col.particulars')}
            </TableColumn>
            <TableColumn align="right" className="w-36">
              {t('journalRegister.col.debit')}
            </TableColumn>
            <TableColumn align="right" className="w-36">
              {t('journalRegister.col.credit')}
            </TableColumn>
          </tr>
        </TableHeader>
        {data.data.map((v) => {
          const voided = v.status === 'voided';
          return (
            <TableBody key={v.voucherId} className={cn(voided && 'text-text-muted')}>
              <tr className="bg-surface-muted font-medium">
                <TableCell sticky="first" kind="date">{formatDate(v.date)}</TableCell>
                <TableCell colSpan={3}>
                  <span className="flex flex-wrap items-center gap-2">
                    <Link to={`/accounting/vouchers/${v.voucherId}`} className={LINK_CLASS}>
                      <VoucherNumber number={v.number} />
                    </Link>
                    <VoucherTypeBadge type={v.type} />
                    {voided ? <VoucherStatusBadge status="voided" /> : null}
                    {v.narration ? <span className="font-normal text-text-muted">{v.narration}</span> : null}
                  </span>
                </TableCell>
              </tr>
              {v.lines.map((line, i) => (
                <TableRow key={`${line.ledgerId}-${i}`}>
                  <TableCell sticky="first" />
                  <TableCell className={cn('pl-6', voided && 'line-through decoration-1')}>
                    <Link to={`/accounting/ledgers/${line.ledgerId}${rangeSearch}`} className={LINK_CLASS}>
                      {line.ledgerName}
                    </Link>
                  </TableCell>
                  <TableCell kind="money" className={cn(voided && 'line-through decoration-1')}>{isPositiveMoney(line.debit) ? formatMoney(line.debit) : ''}</TableCell>
                  <TableCell kind="money" className={cn(voided && 'line-through decoration-1')}>{isPositiveMoney(line.credit) ? formatMoney(line.credit) : ''}</TableCell>
                </TableRow>
              ))}
              <TableRow className="text-sm text-text-muted">
                <TableCell sticky="first" />
                <TableCell align="right" className="italic">{t('journalRegister.voucherTotal')}</TableCell>
                <TableCell kind="money" className="font-medium">{formatMoney(v.total)}</TableCell>
                <TableCell kind="money" className="font-medium">{formatMoney(v.total)}</TableCell>
              </TableRow>
            </TableBody>
          );
        })}
        <TableFooter>
          <tr>
            <TableCell sticky="first" rowHeader colSpan={2}>
              {t('journalRegister.grandTotal', { count: data.totals.count })}
            </TableCell>
            <TableCell kind="money" data-testid="journal-debit">
              {formatMoney(data.totals.debit)}
            </TableCell>
            <TableCell kind="money" data-testid="journal-credit">
              {formatMoney(data.totals.credit)}
            </TableCell>
          </tr>
        </TableFooter>
      </Table>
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
