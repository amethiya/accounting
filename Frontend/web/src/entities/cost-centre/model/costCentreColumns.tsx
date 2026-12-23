import type { CostCentreResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { MasterStatusChip } from '../../../shared/ui/index.js';

export function useCostCentreColumns(): ColumnDef<CostCentreResponse, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<CostCentreResponse, unknown>[]>(
    () => [
      { id: 'name', header: t('masters:costCentre.field.name.label'), accessorFn: (row) => row.name, meta: { mobile: 'title', sortKey: 'name' } },
      { id: 'code', header: t('masters:costCentre.field.code.label'), accessorFn: (row) => row.code ?? '—', meta: { mobile: 'subtitle' } },
      {
        id: 'status',
        header: t('masters:common.field.status.label'),
        cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
        meta: { mobile: 'detail' },
      },
    ],
    [t],
  );
}
