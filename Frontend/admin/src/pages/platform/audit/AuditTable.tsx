import type { AuditEntryView } from '@books/shared';
import { Filter, Lock } from 'lucide-react';
import { useMemo } from 'react';

import { formatAuditTime, useAuditLabels } from './labels.js';
import { auditSummaryParts } from './summary.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { DataTable, StatusChip } from '../../../shared/ui/index.js';
import type { DataTableProps, SortState, StatusChipTone } from '../../../shared/ui/index.js';

export interface AuditTableProps {
  rows: readonly AuditEntryView[];
  loading: boolean;
  /** Platform scope adds the Scope and Company columns. */
  platform: boolean;
  onOpen: (entry: AuditEntryView) => void;
  /** "Filter to this company" (platform scope). */
  onFilterCompany: (companyId: string) => void;
  emptyState: React.ReactNode;
  /** Dims the rows while the next page loads. */
  refreshing?: boolean;
}

/** The table's column type, taken from the shared DataTable so this app needs no direct table dependency. */
type ColumnDef<T> = DataTableProps<T>['columns'][number];

const NO_SORT = (_next: SortState | null): void => undefined;

const SCOPE_TONE: Record<string, StatusChipTone> = { platform: 'primary', partner: 'info', ca_firm: 'warning', company: 'neutral' };

/** The paged table (D3). Server order only (newest first), so no column sorts. Below md the table becomes cards. */
export function AuditTable({ rows, loading, platform, onOpen, onFilterCompany, emptyState, refreshing }: AuditTableProps) {
  const { t, i18n } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const language = i18n.language;

  const columns = useMemo<ColumnDef<AuditEntryView>[]>(() => {
    const cols: ColumnDef<AuditEntryView>[] = [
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
        cell: ({ row }) => <span title={row.original.action}>{labels.action(row.original.action)}</span>,
      },
    ];
    if (platform) {
      cols.push(
        {
          id: 'scope',
          header: t('col.scope'),
          meta: { kind: 'status', mobile: 'detail' },
          cell: ({ row }) => (
            <StatusChip dot={false} tone={SCOPE_TONE[row.original.scopeType] ?? 'neutral'}>{labels.scope(row.original.scopeType)}</StatusChip>
          ),
        },
        {
          id: 'company',
          header: t('col.company'),
          meta: { mobile: 'detail' },
          cell: ({ row }) => {
            const { companyId, companyName } = row.original;
            if (!companyId) return <span className="text-text-muted">-</span>;
            return (
              <span className="flex items-center gap-1.5">
                <span className="break-words">{companyName ?? companyId}</span>
                <button
                  type="button"
                  title={t('filter.filterCompany')}
                  aria-label={t('filter.filterCompany')}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-subtle transition-colors hover:bg-surface-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={(event) => {
                    event.stopPropagation();
                    onFilterCompany(companyId);
                  }}
                >
                  <Filter aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          },
        },
      );
    }
    cols.push(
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
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          if (row.original.detailsHidden) {
            return (
              <span className="inline-flex items-center gap-1.5 text-text-muted">
                <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                {t('detailsHidden.short')}
              </span>
            );
          }
          const parts = auditSummaryParts(row.original);
          if (parts.length === 0) return <span className="text-text-muted">-</span>;
          return (
            <span className="flex flex-col gap-0.5 text-sm">
              {parts.slice(0, 2).map((part) => (
                <span key={part.field} className="break-words">
                  <span className="font-medium">{labels.field(part.field)}</span>
                  {part.from !== undefined || part.to !== undefined ? `: ${part.from ?? t('diff.empty')} → ${part.to ?? t('diff.empty')}` : null}
                </span>
              ))}
              {parts.length > 2 ? <span className="text-xs text-text-muted">{t('summary.more', { count: parts.length - 2 })}</span> : null}
            </span>
          );
        },
      },
    );
    return cols;
  }, [t, labels, language, platform, onFilterCompany]);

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
