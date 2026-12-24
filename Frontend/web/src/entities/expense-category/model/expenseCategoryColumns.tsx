import type { ExpenseCategoryResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { MasterStatusChip } from '../../../shared/ui/index.js';

/** An expense-category row with its `ledgerId` already resolved to a name — baked in by the page via `useResolvedLedgerNames`, never resolved inside `accessorFn` (see `entities/item`'s `ItemRow` doc comment for why). */
export interface ExpenseCategoryRow extends ExpenseCategoryResponse {
  ledgerName: string;
}

export function useExpenseCategoryColumns(): ColumnDef<ExpenseCategoryRow, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<ExpenseCategoryRow, unknown>[]>(() => [
    {
      id: 'name',
      header: t('masters:expenseCategory.field.name.label'),
      accessorFn: (row) => row.name,
      meta: { mobile: 'title', sortKey: 'name' },
    },
    {
      id: 'ledgerName',
      header: t('masters:expenseCategory.field.ledgerId.label'),
      accessorFn: (row) => row.ledgerName,
      cell: ({ row }) =>
        row.original.ledgerId && row.original.ledgerName === '—' ? (
          <span title={row.original.ledgerId}>—</span>
        ) : (
          row.original.ledgerName
        ),
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'status',
      header: t('masters:common.field.status.label'),
      cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
  ], [t]);
}
