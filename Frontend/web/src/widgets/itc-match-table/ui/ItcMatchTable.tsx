import type { ItcBooksView, ItcMatchFlag, ItcMatchRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { FileSearch } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ItcMatchStatusChip } from '../../../entities/gst/index.js';
import { ItcRowActions } from '../../../features/decide-itc-match/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import type { GstT } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { compareMoney, formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { DataTable, EmptyState, StatusChip } from '../../../shared/ui/index.js';
import type { TablePaginationConfig } from '../../../shared/ui/index.js';

const LINK =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export interface ItcMatchTableProps {
  rows: ItcMatchRow[] | undefined;
  loading: boolean;
  period: string;
  periodLabel: string;
  pagination?: TablePaginationConfig | undefined;
}

const noop = () => undefined;

function documentPath(doc: ItcBooksView): string {
  if (doc.documentType === 'purchase_bill') return `/purchase/bills/${doc.id}`;
  if (doc.documentType === 'debit_note') return `/purchase/debit-notes/${doc.id}`;
  return `/expenses/${doc.id}`;
}

/** Display-only total of the four tax heads, summed as decimal strings. */
function sumTax(x: { igst: string; cgst: string; sgst: string; cess: string }): string {
  return sumMoney([x.igst, x.cgst, x.sgst, x.cess]);
}

/** The books number links to the document only when the viewer may open it (`purchase.view` / `expenses.view`). */
function BooksNumber({ doc }: { doc: ItcBooksView }) {
  const canPurchase = usePermission('purchase.view');
  const canExpense = usePermission('expenses.view');
  const text = doc.number ?? doc.supplierBillNumber ?? '-';
  const allowed = doc.documentType === 'expense' ? canExpense : canPurchase;
  return allowed ? (
    <Link to={documentPath(doc)} className={LINK}>
      {text}
    </Link>
  ) : (
    <span className="font-medium text-text">{text}</span>
  );
}

const HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;

function Differences({ row }: { row: ItcMatchRow }) {
  const { t } = useGstTranslation();
  const diff = row.differences;
  if (!diff) return <span className="text-text-muted">-</span>;
  const lines = [{ label: t('gst:itc.col.taxable'), amount: diff.taxable }, ...HEADS.map((h) => ({ label: h.toUpperCase(), amount: diff[h] }))].filter(
    (d) => compareMoney(d.amount, '0.00') !== 0,
  );
  if (lines.length === 0) return <span className="text-text-muted">-</span>;
  return (
    <ul className="flex flex-col gap-0.5 text-right text-sm tabular-nums text-danger">
      {lines.map((d) => (
        <li key={d.label}>
          <span className="mr-1 text-xs">{d.label}</span>
          {formatMoney(d.amount)}
        </li>
      ))}
    </ul>
  );
}

const FLAG_TONE: Record<ItcMatchFlag, 'info' | 'warning' | 'danger'> = {
  date_differs: 'info',
  itc_not_available: 'warning',
  past_itc_deadline: 'danger',
};

function columns(t: GstT, period: string): ColumnDef<ItcMatchRow, unknown>[] {
  return [
    {
      id: 'status',
      header: t('gst:itc.col.status'),
      cell: ({ row }) => <ItcMatchStatusChip status={row.original.status} />,
      meta: { kind: 'status', mobile: 'title' },
    },
    {
      id: 'supplier',
      header: t('gst:itc.col.supplier'),
      cell: ({ row }) => {
        const name = row.original.portal?.supplierName ?? row.original.books?.supplierName ?? '-';
        const gstin = row.original.portal?.supplierGstin ?? row.original.books?.supplierGstin ?? null;
        return (
          <div className="min-w-0">
            <p className="truncate font-medium text-text">{name}</p>
            {gstin ? <p className="text-xs tabular-nums text-text-muted">{gstin}</p> : <p className="text-xs text-warning">{t('gst:itc.noGstin')}</p>}
          </div>
        );
      },
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'portal',
      header: t('gst:itc.col.portalDocument'),
      cell: ({ row }) => {
        const p = row.original.portal;
        if (!p) return <span className="text-text-muted">-</span>;
        return (
          <div className="min-w-0 text-sm">
            <p className="font-medium text-text">{p.docNumber}</p>
            <p className="text-xs text-text-muted">{formatDate(p.docDate)}</p>
            <p className="text-xs tabular-nums text-text-muted">
              {formatMoney(p.taxable)} · {formatMoney(sumTax(p))}
            </p>
          </div>
        );
      },
      meta: { mobile: 'detail' },
    },
    {
      id: 'books',
      header: t('gst:itc.col.booksDocument'),
      cell: ({ row }) => {
        const b = row.original.books;
        if (!b) return <span className="text-text-muted">-</span>;
        return (
          <div className="min-w-0 text-sm">
            <BooksNumber doc={b} />
            {b.supplierBillNumber && b.supplierBillNumber !== b.number ? <p className="text-xs text-text-muted">{b.supplierBillNumber}</p> : null}
            <p className="text-xs text-text-muted">{formatDate(b.supplierBillDate ?? b.date)}</p>
            <p className="text-xs tabular-nums text-text-muted">
              {formatMoney(b.taxable)} · {formatMoney(sumTax(b))}
            </p>
          </div>
        );
      },
      meta: { mobile: 'detail' },
    },
    {
      id: 'difference',
      header: t('gst:itc.col.difference'),
      cell: ({ row }) => <Differences row={row.original} />,
      meta: { kind: 'money', mobile: 'detail' },
    },
    {
      id: 'flags',
      header: t('gst:itc.col.flags'),
      cell: ({ row }) =>
        row.original.flags.length === 0 ? (
          <span className="text-text-muted">-</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {row.original.flags.map((f) => (
              <StatusChip key={f} tone={FLAG_TONE[f]} dot={false}>
                {t(`gst:itc.flag.${f}`)}
              </StatusChip>
            ))}
          </div>
        ),
      meta: { mobile: 'detail' },
    },
    {
      id: 'actions',
      header: t('gst:itc.col.next'),
      cell: ({ row }) => <ItcRowActions row={row.original} period={period} />,
      meta: { mobile: 'detail', hideable: false },
    },
  ];
}

/** The ITC match table (T-1913 D5). Presentational: the page owns the query, paging and filters. Below md the table becomes stacked cards. */
export function ItcMatchTable({ rows, loading, period, periodLabel, pagination }: ItcMatchTableProps) {
  const { t } = useGstTranslation();
  return (
    <DataTable<ItcMatchRow>
      columns={columns(t, period)}
      data={rows ?? []}
      loading={loading}
      sort={null}
      onSortChange={noop}
      getRowId={(r) => r.key}
      maxHeight="none"
      pagination={pagination}
      emptyState={<EmptyState icon={FileSearch} variant="inline" title={t('gst:itc.empty.title', { period: periodLabel })} description={t('gst:itc.empty.description')} />}
    />
  );
}
