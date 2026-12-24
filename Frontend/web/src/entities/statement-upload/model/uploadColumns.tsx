import type { StatementUploadResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Badge } from '../../../shared/ui/index.js';
import { UploadStatusBadge } from '../ui/UploadStatusBadge.js';

function periodText(upload: StatementUploadResponse): string {
  if (!upload.periodFrom || !upload.periodTo) {
    return '—';
  }
  return `${formatDate(upload.periodFrom)} – ${formatDate(upload.periodTo)}`;
}

/** Columns for the Uploads list (T-0411 WP-B). */
export function useUploadColumns(): ColumnDef<StatementUploadResponse, unknown>[] {
  const { t } = useStatementTranslation();
  return useMemo(() => [
    {
      id: 'file',
      header: t('statement:upload.list.column.file'),
      accessorFn: (row) => row.originalFilename,
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <span className="flex min-w-0 items-center gap-2 font-medium text-text">
          <span className="truncate" title={row.original.originalFilename}>
            {row.original.originalFilename}
          </span>
          <Badge variant="neutral" className="shrink-0">
            {enumLabel(t, 'fileType', row.original.fileType)}
          </Badge>
        </span>
      ),
    },
    {
      id: 'bankAccount',
      header: t('statement:upload.list.column.bankAccount'),
      accessorFn: (row) => row.bankAccountName,
      meta: { mobile: 'subtitle' },
    },
    {
      id: 'period',
      header: t('statement:upload.list.column.period'),
      accessorFn: (row) => periodText(row),
      cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{periodText(row.original)}</span>,
      meta: { kind: 'date', mobile: 'detail' },
    },
    {
      id: 'rows',
      header: t('statement:upload.list.column.rows'),
      accessorFn: (row) => row.rowCount,
      cell: ({ row }) => <span className="tabular-nums">{row.original.status === 'parsed' ? row.original.rowCount : '—'}</span>,
      meta: { kind: 'number', align: 'right', mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('statement:upload.list.column.status'),
      cell: ({ row }) => <UploadStatusBadge status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
    {
      id: 'uploaded',
      header: t('statement:upload.list.column.uploaded'),
      accessorFn: (row) => row.createdAt,
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.createdAt)}</span>
          <span className="text-xs text-text-muted">{row.original.uploadedBy.name}</span>
        </span>
      ),
      meta: { kind: 'date', mobile: 'detail' },
    },
    {
      id: 'settled',
      header: t('statement:upload.list.column.settled'),
      accessorFn: (row) => row.assignedCount,
      cell: ({ row }) =>
        row.original.status === 'parsed' ? (
          <span className="whitespace-nowrap tabular-nums">
            {row.original.assignedCount}/{row.original.rowCount}
          </span>
        ) : (
          '—'
        ),
      meta: { kind: 'number', align: 'right', mobile: 'detail' },
    },
  ], [t]);
}
