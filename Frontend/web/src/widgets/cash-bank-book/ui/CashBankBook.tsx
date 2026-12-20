import type { CashBankBookResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { VoucherNumber, VoucherTypeBadge } from '../../../entities/voucher/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { EmptyState, FadeIn, Pagination } from '../../../shared/ui/index.js';
import { ReportTable } from '../../report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../report-viewer/index.js';

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

type Row = Record<string, unknown> & { voucher?: CashBankBookResponse['data'][number] };

export interface CashBankBookProps {
  /** `cash` or `bank`: only the captions and the empty text differ. */
  kind: 'cash' | 'bank';
  data: CashBankBookResponse;
  dateFrom: string;
  dateTo: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

/**
 * The cash book or bank book (T-1722 D2): an opening row first (the page's own opening balance from page 2
 * on), the entries with receipts, payments and a running Dr/Cr balance, then the period totals and the
 * closing balance. A voucher number opens the voucher, a counter ledger opens its statement.
 */
export function CashBankBook({ kind, data, dateFrom, dateTo, onPageChange, onPageSizeChange }: CashBankBookProps) {
  const { t } = useAppTranslation('reports');
  const labelPrefix = kind === 'cash' ? 'cashBook' : 'bankBook';
  const rangeSearch = `?dateFrom=${dateFrom}&dateTo=${dateTo}`;

  const columns: ReportTableColumn<Row>[] = [
    { key: 'date', header: t('cashBook.col.date'), kind: 'date' },
    { key: 'type', header: t('cashBook.col.type'), render: (r) => (r.data.voucher ? <VoucherTypeBadge type={r.data.voucher.type} /> : null) },
    {
      key: 'number',
      header: t('cashBook.col.number'),
      render: (r) =>
        r.data.voucher ? (
          <Link to={`/accounting/vouchers/${r.data.voucher.voucherId}`} className={LINK_CLASS}>
            <VoucherNumber number={r.data.voucher.number} />
          </Link>
        ) : null,
    },
    {
      key: 'particulars',
      header: t('cashBook.col.particulars'),
      render: (r) => {
        if (!r.data.voucher) return <span className="whitespace-nowrap">{String(r.data.label ?? '')}</span>;
        const v = r.data.voucher;
        const more = v.counterLedgerCount - v.counterLedgers.length;
        return (
          <span className="flex flex-wrap items-center gap-x-1">
            {v.counterLedgers.map((l, i) => (
              <span key={l.id}>
                <Link to={`/accounting/ledgers/${l.id}${rangeSearch}`} className={LINK_CLASS}>
                  {l.name}
                </Link>
                {i < v.counterLedgers.length - 1 ? ',' : ''}
              </span>
            ))}
            {more > 0 ? <span className="text-text-muted">{t('cashBook.more', { count: more })}</span> : null}
          </span>
        );
      },
    },
    { key: 'narration', header: t('cashBook.col.narration') },
    { key: 'receipt', header: t('cashBook.col.receipts'), kind: 'money' },
    { key: 'payment', header: t('cashBook.col.payments'), kind: 'money' },
    { key: 'balance', header: t('cashBook.col.balance'), kind: 'balance' },
  ];

  const opening = data.page > 1 ? data.pageOpening : data.opening;
  const rows: ReportTableRow<Row>[] = [
    {
      id: 'opening',
      kind: 'group',
      data: { label: data.page > 1 ? t('cashBook.broughtForward') : t('cashBook.opening'), balance: opening },
    },
    ...data.data.map<ReportTableRow<Row>>((v) => ({
      id: `${v.voucherId}-${v.date}-${v.number ?? ''}-${v.balance.amount}-${v.receipt}-${v.payment}`,
      kind: 'data',
      data: {
        date: v.date,
        narration: v.narration ?? '',
        receipt: isNonZero(v.receipt) ? v.receipt : '',
        payment: isNonZero(v.payment) ? v.payment : '',
        balance: v.balance,
        voucher: v,
      },
    })),
    { id: 'totals', kind: 'total', data: { label: t('cashBook.totals'), receipt: data.totals.receipt, payment: data.totals.payment } },
    { id: 'closing', kind: 'total', data: { label: t('cashBook.closing'), balance: data.closing } },
  ];

  if (data.data.length === 0 && data.total === 0) {
    return (
      <div className="flex flex-col gap-3">
        <ReportTable columns={columns} rows={rows} caption={t(`${labelPrefix}.caption`)} />
        <EmptyState title={t(`${labelPrefix}.empty.title`)} description={t(`${labelPrefix}.empty.body`)} />
      </div>
    );
  }

  return (
    <FadeIn className="flex flex-col gap-3" data-testid={`${kind}-book`}>
      <ReportTable columns={columns} rows={rows} caption={t(`${labelPrefix}.caption`)} />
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

function isNonZero(amount: string): boolean {
  return /[1-9]/.test(amount);
}
