import type { TaxRateResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { formatPercent } from '../../../shared/lib/money.js';
import { MasterStatusChip } from '../../../shared/ui/index.js';

export function useTaxRateColumns(): ColumnDef<TaxRateResponse, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<TaxRateResponse, unknown>[]>(() => [
    {
      id: 'name',
      header: t('masters:taxRate.field.name.label'),
      accessorFn: (row) => row.name,
      meta: { mobile: 'title', sortKey: 'name' },
    },
    {
      id: 'rate',
      header: t('masters:taxRate.field.rate.label'),
      accessorFn: (row) => row.rate,
      cell: ({ row }) => formatPercent(row.original.rate),
      meta: { kind: 'number', align: 'right', mobile: 'subtitle', sortKey: 'rate' },
    },
    {
      id: 'cessRate',
      header: t('masters:taxRate.list.column.cessRate'),
      accessorFn: (row) => row.cessRate,
      cell: ({ row }) => formatPercent(row.original.cessRate),
      meta: { kind: 'number', align: 'right', mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('masters:common.field.status.label'),
      cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
  ], [t]);
}
