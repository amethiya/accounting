import type { HsnCodeResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { enumLabel, useMastersTranslation } from '../../../shared/i18n/index.js';
import { Badge, MasterStatusChip } from '../../../shared/ui/index.js';

/** An HSN/SAC row with `defaultTaxRateId` already resolved to a "GST rate" label — baked in by the page via `useAllTaxRates`, never resolved inside `accessorFn` (see `entities/item`'s `ItemRow` doc comment for why). */
export interface HsnCodeRow extends HsnCodeResponse {
  defaultTaxRateLabel: string;
}

export function useHsnCodeColumns(): ColumnDef<HsnCodeRow, unknown>[] {
  const { t } = useMastersTranslation();
  return useMemo<ColumnDef<HsnCodeRow, unknown>[]>(() => [
    {
      id: 'code',
      header: t('masters:hsnCode.field.code.label'),
      accessorFn: (row) => row.code,
      meta: { mobile: 'title', sortKey: 'code' },
    },
    {
      id: 'kind',
      header: t('masters:hsnCode.field.kind.label'),
      cell: ({ row }) => (
        <Badge variant={row.original.kind === 'hsn' ? 'neutral' : 'info'}>{enumLabel(t, 'hsnKind', row.original.kind)}</Badge>
      ),
      meta: { mobile: 'detail' },
    },
    {
      id: 'description',
      header: t('masters:hsnCode.field.description.label'),
      accessorFn: (row) => row.description,
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'defaultTaxRateLabel',
      header: t('masters:hsnCode.field.defaultTaxRateId.label'),
      accessorFn: (row) => row.defaultTaxRateLabel,
      cell: ({ row }) =>
        row.original.defaultTaxRateId && row.original.defaultTaxRateLabel === '—' ? (
          <span title={row.original.defaultTaxRateId}>—</span>
        ) : (
          row.original.defaultTaxRateLabel
        ),
      meta: { align: 'right', mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('masters:common.field.status.label'),
      cell: ({ row }) => <MasterStatusChip status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
  ], [t]);
}
