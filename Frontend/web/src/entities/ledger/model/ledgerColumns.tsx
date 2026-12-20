import { PROFIT_VIEW_KEYS, type LedgerResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { formatDrCr } from '../../../shared/lib/money.js';
import { MasterStatusChip } from '../../../shared/ui/index.js';
import { ViewStatementLink } from '../ui/ViewStatementLink.js';

/**
 * A ledger row with its group path already resolved. The path is baked into
 * the row data (by the page, via `useAllLedgerGroups` + `ledgerGroupPath`)
 * rather than looked up inside the column's `accessorFn` — `packages/ui`'s
 * `DataTable` (TanStack Table) caches a row's computed cell values keyed off
 * the `data` array reference, not `columns`, so a resolver that only
 * finishes loading *after* the ledgers list already rendered (the common
 * case: `useAllLedgerGroups` pages through up to 1,400+ rows) would never
 * get its cached "—" result recomputed once real data arrived. Baking the
 * value into `data` sidesteps that entirely: a new resolved path means a
 * new row object, which TanStack always treats as fresh.
 */
export interface LedgerRow extends LedgerResponse {
  groupPath: string;
}

/**
 * Columns for the Ledgers list. `entities/ledger` must not import
 * `entities/ledger-group` (T-0311 AC 19), so the page composes both
 * entities: it resolves `groupPath` per row (see `LedgerRow`'s doc comment)
 * before handing rows to `MastersListView`.
 */
export function useLedgerColumns(): ColumnDef<LedgerRow, unknown>[] {
  const { t } = useMastersTranslation();
  // T-0806 D4/D6: the statement shows profit figures, so the link needs `reports.view` (hidden, not disabled, without it).
  const canViewStatement = useAllPermissions(PROFIT_VIEW_KEYS);
  return useMemo<ColumnDef<LedgerRow, unknown>[]>(() => [
    {
      id: 'name',
      header: t('masters:ledger.field.name.label'),
      accessorFn: (row) => row.name,
      meta: { mobile: 'title', sortKey: 'name' },
    },
    {
      id: 'code',
      header: t('masters:ledger.field.code.label'),
      accessorFn: (row) => row.code ?? '—',
      meta: { sortKey: 'code' },
    },
    {
      id: 'group',
      header: t('masters:ledger.field.groupId.label'),
      accessorFn: (row) => row.groupPath || '—',
      cell: ({ row }) =>
        row.original.groupPath ? row.original.groupPath : <span title={row.original.groupId}>—</span>,
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'openingBalance',
      header: t('masters:ledger.field.openingBalance.label'),
      accessorFn: (row) => row.openingBalance,
      cell: ({ row }) => formatDrCr(row.original.openingBalance, row.original.openingDrCr),
      meta: { kind: 'money', align: 'right', mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('masters:common.field.status.label'),
      cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
    ...(canViewStatement
      ? [
          {
            id: 'statement',
            header: t('masters:ledger.list.viewStatement'),
            cell: ({ row }: { row: { original: LedgerRow } }) => (
              <ViewStatementLink ledgerId={row.original.id} ledgerName={row.original.name} />
            ),
            meta: { mobile: 'detail' as const },
          } satisfies ColumnDef<LedgerRow, unknown>,
        ]
      : []),
  ], [t, canViewStatement]);
}
