import type { AuditEntryView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { AuditActionLabel, auditSummaryParts, formatAuditTime, useAuditLabels } from '../../../entities/audit-entry/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { DataTable } from '../../../shared/ui/index.js';
import type { SortState } from '../../../shared/ui/index.js';

export interface AuditLogTableProps {
  rows: readonly AuditEntryView[];
  loading: boolean;
  onOpen: (entry: AuditEntryView) => void;
  emptyState: React.ReactNode;
  /** Dims the rows while the next page loads. */
  refreshing?: boolean;
}

const NO_SORT = (_next: SortState | null): void => undefined;

/** The paged table (D3). Server order only (newest first), so no column sorts. Below md the table becomes cards. */
export function AuditLogTable({ rows, loading, onOpen, emptyState, refreshing }: AuditLogTableProps) {
  const { t, i18n } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const language = i18n.language;

  const columns = useMemo<ColumnDef<AuditEntryView, unknown>[]>(
    () => [
      {
        id: 'when',
        header: t('col.when'),
        meta: { kind: 'date', mobile: 'title' },
        cell: ({ row }) => (
          <span title={formatAuditTime(row.original.occurredAt, language, true)} className="tabular-nums">
            {formatAuditTime(row.original.occurredAt, language)}
          </span>
        ),
      },
      {
        id: 'user',
        header: t('col.user'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => {
          const actor = row.original.actor;
          if (!actor) return <span className="text-text-muted">{t('system')}</span>;
          return <span title={actor.email ?? undefined}>{actor.name ?? actor.email ?? t('system')}</span>;
        },
      },
      {
        id: 'action',
        header: t('col.action'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => <AuditActionLabel action={row.original.action} />,
      },
      {
        id: 'record',
        header: t('col.record'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const { entityType, entityId } = row.original;
          if (!entityType && !entityId) return <span className="text-text-muted">-</span>;
          return (
            <span className="flex flex-col">
              <span>{labels.entityType(entityType)}</span>
              {entityId ? (
                <span className="font-mono text-xs text-text-muted" title={entityId}>
                  {entityId.length > 10 ? `${entityId.slice(0, 8)}…` : entityId}
                </span>
              ) : null}
            </span>
          );
        },
      },
      {
        id: 'summary',
        header: t('col.summary'),
        meta: { mobile: 'hidden' },
        cell: ({ row }) => {
          if (row.original.detailsHidden) return <span className="text-text-muted">{t('detailsHidden.short')}</span>;
          const parts = auditSummaryParts(row.original);
          if (parts.length === 0) return <span className="text-text-muted">-</span>;
          return (
            <span className="flex flex-col gap-0.5 text-sm">
              {parts.slice(0, 2).map((part) => (
                <span key={part.field} className="break-words">
                  <span className="font-medium">{labels.field(part.field)}</span>
                  {part.from !== undefined || part.to !== undefined
                    ? `: ${part.from ?? t('diff.empty')} → ${part.to ?? t('diff.empty')}`
                    : null}
                </span>
              ))}
              {parts.length > 2 ? <span className="text-xs text-text-muted">{t('summary.more', { count: parts.length - 2 })}</span> : null}
            </span>
          );
        },
      },
    ],
    [t, labels, language],
  );

  return (
    <div className={`transition-opacity duration-fast ease-standard ${refreshing ? 'opacity-60' : ''}`} aria-busy={refreshing || loading}>
      <DataTable<AuditEntryView>
        columns={columns}
        data={[...rows]}
        loading={loading}
        sort={null}
        onSortChange={NO_SORT}
        onRowClick={onOpen}
        getRowId={(row) => row.id}
        emptyState={emptyState}
      />
    </div>
  );
}
