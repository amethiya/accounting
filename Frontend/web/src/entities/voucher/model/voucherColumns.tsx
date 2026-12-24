import type { VoucherSummaryView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { VoucherNumber } from '../ui/VoucherNumber.js';
import { VoucherStatusBadge } from '../ui/VoucherStatusBadge.js';
import { VoucherTypeBadge } from '../ui/VoucherTypeBadge.js';

/** Columns of the voucher list: date, number, type, narration, amount, status, created by. */
export function useVoucherColumns(): ColumnDef<VoucherSummaryView, unknown>[] {
  const { t } = useAccountingTranslation();
  return useMemo<ColumnDef<VoucherSummaryView, unknown>[]>(
    () => [
      {
        id: 'date',
        header: t('accounting:list.column.date'),
        accessorFn: (row) => row.date,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>,
        meta: { sortKey: 'date', kind: 'date', mobile: 'subtitle' },
      },
      {
        id: 'number',
        header: t('accounting:list.column.number'),
        accessorFn: (row) => row.number ?? '',
        cell: ({ row }) => <VoucherNumber number={row.original.number} />,
        meta: { sortKey: 'number', kind: 'text', mobile: 'title' },
      },
      {
        id: 'type',
        header: t('accounting:list.column.type'),
        accessorFn: (row) => enumLabel(t, 'voucherType', row.type),
        cell: ({ row }) => <VoucherTypeBadge type={row.original.type} />,
        meta: { mobile: 'detail' },
      },
      {
        id: 'narration',
        header: t('accounting:list.column.narration'),
        accessorFn: (row) => row.narration ?? '',
        cell: ({ row }) => (
          <span className="block max-w-[28rem] truncate" title={row.original.narration ?? undefined}>
            {row.original.narration || '—'}
          </span>
        ),
        meta: { mobile: 'detail' },
      },
      {
        id: 'amount',
        header: t('accounting:list.column.amount'),
        accessorFn: (row) => row.amount,
        cell: ({ row }) => formatMoney(row.original.amount),
        meta: { align: 'right', kind: 'money', mobile: 'detail' },
      },
      {
        id: 'status',
        header: t('accounting:list.column.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <VoucherStatusBadge status={row.original.status} />,
        meta: { mobile: 'detail' },
      },
      {
        id: 'createdBy',
        header: t('accounting:list.column.createdBy'),
        accessorFn: (row) => row.createdBy.fullName,
        meta: { mobile: 'hidden' },
      },
    ],
    [t],
  );
}
