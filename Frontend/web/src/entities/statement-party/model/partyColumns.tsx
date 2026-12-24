import type { StatementPartyResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { LinkedToCell } from '../ui/LinkedToCell.js';

/** Columns for the Parties list (T-0411 WP-D). */
export function useStatementPartyColumns(): ColumnDef<StatementPartyResponse, unknown>[] {
  const { t } = useStatementTranslation();
  return useMemo(() => [
    {
      id: 'name',
      header: t('statement:parties.column.name'),
      accessorFn: (row) => row.name,
      cell: ({ row }) => <span className="font-medium text-text">{row.original.name}</span>,
      meta: { mobile: 'title', sortKey: 'name' },
    },
    {
      id: 'linkedTo',
      header: t('statement:parties.column.linkedTo'),
      accessorFn: (row) => row.linkedParty?.name ?? '',
      cell: ({ row }) => <LinkedToCell party={row.original} />,
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'unassignedCount',
      header: t('statement:parties.column.unassigned'),
      accessorFn: (row) => row.unassignedCount,
      cell: ({ row }) => <span className="tabular-nums">{row.original.unassignedCount}</span>,
      meta: { kind: 'number', align: 'right', mobile: 'detail', sortKey: 'unassignedCount' },
    },
    {
      id: 'assignedCount',
      header: t('statement:parties.column.assigned'),
      accessorFn: (row) => row.assignedCount,
      cell: ({ row }) => <span className="tabular-nums">{row.original.assignedCount}</span>,
      meta: { kind: 'number', align: 'right', mobile: 'detail', sortKey: 'assignedCount' },
    },
    {
      id: 'purchaseTotal',
      header: enumLabel(t, 'statementSide', 'purchase', 'long'),
      accessorFn: (row) => row.purchaseTotal,
      cell: ({ row }) => formatMoney(row.original.purchaseTotal),
      meta: { kind: 'money', align: 'right', mobile: 'detail' },
    },
    {
      id: 'salesTotal',
      header: enumLabel(t, 'statementSide', 'sales', 'long'),
      accessorFn: (row) => row.salesTotal,
      cell: ({ row }) => formatMoney(row.original.salesTotal),
      meta: { kind: 'money', align: 'right', mobile: 'detail' },
    },
  ], [t]);
}
