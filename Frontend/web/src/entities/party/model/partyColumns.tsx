import type { PartyResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { resolveStateName } from './partyDisplay.js';
import { enumLabel, useMastersTranslation } from '../../../shared/i18n/index.js';
import { formatDrCr, formatMoney } from '../../../shared/lib/money.js';
import { Badge, MasterStatusChip } from '../../../shared/ui/index.js';

/**
 * Columns for the Customers/Suppliers list (T-0311 WP-E1's per-resource
 * table). A `both` party carries a "Both" badge next to its name in either
 * list, so it's clear why the same row shows up on both tabs. Headers come
 * from the `masters` namespace, so they follow a language switch.
 */
export function usePartyColumns(options: { showCreditLimit?: boolean } = {}): ColumnDef<PartyResponse, unknown>[] {
  const { t } = useMastersTranslation();
  const showCreditLimit = options.showCreditLimit ?? false;
  return useMemo(
    () => [
      {
        id: 'name',
        header: t('masters:party.field.name.label'),
        accessorFn: (row) => row.name,
        meta: { mobile: 'title', sortKey: 'name' },
        cell: ({ row }) => (
          <span className="font-medium text-text">
            {row.original.name}
            {row.original.partyType === 'both' ? (
              <Badge variant="info" className="ml-2 align-middle">
                {enumLabel(t, 'partyType', 'both')}
              </Badge>
            ) : null}
          </span>
        ),
      },
      {
        id: 'gstin',
        header: t('masters:party.field.gstin.label'),
        accessorFn: (row) => row.gstin ?? '—',
        meta: { mobile: 'subtitle' },
      },
      {
        id: 'state',
        header: t('masters:party.field.stateCode.label'),
        accessorFn: (row) => row.stateCode,
        cell: ({ row }) => resolveStateName(t, row.original.stateCode),
        meta: { mobile: 'detail' },
      },
      {
        id: 'phone',
        header: t('masters:party.field.phone.label'),
        accessorFn: (row) => row.phone ?? '—',
        meta: { mobile: 'detail' },
      },
      {
        id: 'openingBalance',
        header: t('masters:party.field.openingBalance.label'),
        accessorFn: (row) => row.openingBalance,
        cell: ({ row }) => formatDrCr(row.original.openingBalance, row.original.openingDrCr),
        meta: { kind: 'money', align: 'right', mobile: 'detail' },
      },
      {
        id: 'creditDays',
        header: t('masters:party.field.creditDays.label'),
        accessorFn: (row) => row.creditDays ?? '—',
        meta: { kind: 'number', align: 'right', mobile: 'detail' },
      },
      ...(showCreditLimit
        ? [
            {
              id: 'creditLimit',
              header: t('masters:party.form.creditLimit.label'),
              accessorFn: (row: PartyResponse) => row.creditLimit ?? '—',
              cell: ({ row }: { row: { original: PartyResponse } }) => (row.original.creditLimit === null ? '—' : formatMoney(row.original.creditLimit)),
              // Not on the phone card: a secondary figure (T-1314 D3).
              meta: { kind: 'money' as const, align: 'right' as const, mobile: 'hidden' as const },
            },
          ]
        : []),
      {
        id: 'status',
        header: t('masters:common.field.status.label'),
        cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
        meta: { mobile: 'detail' },
      },
    ],
    [t, showCreditLimit],
  );
}
