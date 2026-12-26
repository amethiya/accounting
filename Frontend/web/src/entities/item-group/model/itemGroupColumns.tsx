import type { ItemGroupResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { MasterStatusChip } from '../../../shared/ui/index.js';

export function useItemGroupColumns(): ColumnDef<ItemGroupResponse, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<ItemGroupResponse, unknown>[]>(
    () => [
      { id: 'name', header: t('masters:itemGroup.field.name.label'), accessorFn: (row) => row.name, meta: { mobile: 'title', sortKey: 'name' } },
      { id: 'kind', header: t('masters:itemGroup.field.kind.label'), accessorFn: (row) => t(`masters:itemGroup.kind.${row.kind}`), meta: { mobile: 'subtitle' } },
      { id: 'itemCount', header: t('masters:itemGroup.field.itemCount.label'), accessorFn: (row) => row.itemCount, meta: { kind: 'number', align: 'right', mobile: 'detail' } },
      { id: 'status', header: t('masters:common.field.status.label'), cell: ({ row }) => <MasterStatusChip status={row.original.status} />, meta: { mobile: 'detail' } },
    ],
    [t],
  );
}
