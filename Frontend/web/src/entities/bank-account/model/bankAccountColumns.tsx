import type { BankAccountResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { MasterStatusChip } from '../../../shared/ui/index.js';

export function useBankAccountColumns(): ColumnDef<BankAccountResponse, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<BankAccountResponse, unknown>[]>(() => [
    {
      id: 'name',
      header: t('masters:bankAccount.field.name.label'),
      accessorFn: (row) => row.name,
      meta: { mobile: 'title', sortKey: 'name' },
    },
    {
      id: 'bankName',
      header: t('masters:bankAccount.list.column.bankName'),
      accessorFn: (row) => row.bankName ?? '—',
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'accountNumber',
      header: t('masters:bankAccount.field.accountNumber.label'),
      accessorFn: (row) => row.accountNumber,
      cell: ({ row }) => <span className="tabular-nums">{row.original.accountNumber}</span>,
      meta: { mobile: 'detail' },
    },
    {
      id: 'ifsc',
      header: t('masters:bankAccount.field.ifsc.label'),
      accessorFn: (row) => row.ifsc,
      meta: { mobile: 'detail' },
    },
    {
      id: 'branch',
      header: t('masters:bankAccount.field.branch.label'),
      accessorFn: (row) => row.branch ?? '—',
      meta: { mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('masters:common.field.status.label'),
      cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
  ], [t]);
}
