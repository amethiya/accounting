import type { ItemResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { enumLabel, useMastersTranslation } from '../../../shared/i18n/index.js';
import { formatRate } from '../../../shared/lib/money.js';
import { Badge, MasterStatusChip } from '../../../shared/ui/index.js';

/**
 * An item row with its `taxRateId` already resolved to a "GST rate" label
 * (T-0311 WP-E2). Baked into the row data by the page, via
 * `useAllTaxRates` — never resolved inside the column's `accessorFn`:
 * `packages/ui`'s `DataTable` (TanStack Table) caches a row's computed cell
 * values keyed off the `data` array reference, not `columns`, so a resolver
 * that only finishes loading *after* the items list already rendered would
 * never get its cached "—" result recomputed once real data arrived (the
 * same trap `entities/ledger`'s `LedgerRow` documents).
 */
export interface ItemRow extends ItemResponse {
  taxRateLabel: string;
}

export function useItemColumns(): ColumnDef<ItemRow, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<ItemRow, unknown>[]>(() => [
    {
      id: 'name',
      header: t('masters:item.field.name.label'),
      accessorFn: (row) => row.name,
      meta: { mobile: 'title', sortKey: 'name' },
    },
    {
      id: 'code',
      header: t('masters:item.field.code.label'),
      accessorFn: (row) => row.code ?? '—',
      meta: { sortKey: 'code' },
    },
    {
      id: 'itemType',
      header: t('masters:item.field.itemType.label'),
      cell: ({ row }) => (
        <Badge variant={row.original.itemType === 'goods' ? 'neutral' : 'info'}>
          {enumLabel(t, 'itemType', row.original.itemType)}
        </Badge>
      ),
      meta: { mobile: 'detail' },
    },
    {
      id: 'group',
      header: t('masters:item.field.groupId.label'),
      accessorFn: (row) => row.groupName ?? '—',
      meta: { mobile: 'detail' },
    },
    {
      id: 'unit',
      header: t('masters:item.field.unit.label'),
      accessorFn: (row) => row.unit,
      meta: { mobile: 'detail' },
    },
    {
      id: 'hsnCode',
      header: t('masters:item.list.column.hsnCode'),
      accessorFn: (row) => row.hsnCode ?? '—',
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'taxRateLabel',
      header: t('masters:item.field.taxRateId.label'),
      accessorFn: (row) => row.taxRateLabel,
      cell: ({ row }) =>
        row.original.taxRateId && row.original.taxRateLabel === '—' ? (
          <span title={row.original.taxRateId}>—</span>
        ) : (
          row.original.taxRateLabel
        ),
      meta: { align: 'right', mobile: 'detail' },
    },
    {
      id: 'saleRate',
      header: t('masters:item.field.saleRate.label'),
      accessorFn: (row) => row.saleRate,
      cell: ({ row }) => row.original.saleRate === null ? '—' : formatRate(row.original.saleRate),
      meta: { kind: 'money', align: 'right', mobile: 'detail' },
    },
    {
      id: 'purchaseRate',
      header: t('masters:item.field.purchaseRate.label'),
      accessorFn: (row) => row.purchaseRate,
      cell: ({ row }) => row.original.purchaseRate === null ? '—' : formatRate(row.original.purchaseRate),
      meta: { kind: 'money', align: 'right', mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('masters:common.field.status.label'),
      cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
  ], [t]);
}
