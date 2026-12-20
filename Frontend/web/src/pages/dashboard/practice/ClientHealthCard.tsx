import type { ClientHealthLevel, PracticeDashboardView, PracticeDashboardClientRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { PracticeCardError } from './PracticeCardError.js';
import { useActingContext } from '../../../shared/hooks/useActingContext.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { formatRelative } from '../../../shared/lib/relativeTime.js';
import { Card, DataTable, EmptyState, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';

type Clients = PracticeDashboardView['clients'];

const TONE: Record<ClientHealthLevel, 'danger' | 'warning' | 'success'> = { attention: 'danger', watch: 'warning', ok: 'success' };
const LEVELS: ClientHealthLevel[] = ['attention', 'watch', 'ok'];
const LINK = 'font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ClientHealthCardProps {
  clients: Clients | undefined;
  /** Whether the response carried the request figures (`requests !== null`, i.e. the caller holds `tasks.view`). */
  showRequests: boolean;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Client health (T-2713 D3): summary chips, then up to 20 rows ordered by the server (attention first) with the reason text.
 * Reasons and request columns follow what the server returned; nothing is derived or granted on the client.
 */
export function ClientHealthCard({ clients, showRequests, isError, onRetry }: ClientHealthCardProps) {
  const { t, i18n } = useAppTranslation('dashboard');
  const { switchToCompany, status: contextStatus } = useActingContext();
  const canAdd = usePermission('company.create');
  const [opening, setOpening] = useState<string | null>(null);
  const title = t('practice.dash.health.title');

  const openBooks = useCallback(async (row: PracticeDashboardClientRow) => {
    if (opening !== null) return;
    setOpening(row.company.id);
    try {
      await switchToCompany(row.company.id);
    } catch (error) {
      toast({ tone: 'danger', title: t('practice.dash.health.switchFailed'), description: translateApiError(error) });
    } finally {
      setOpening(null);
    }
  }, [opening, switchToCompany, t]);

  const columns = useMemo<ColumnDef<PracticeDashboardClientRow, unknown>[]>(() => {
    function reasonText(row: PracticeDashboardClientRow): string[] {
      const out: string[] = [];
      for (const reason of row.reasons) {
        if (reason === 'over_sla') out.push(t('practice.dash.health.reason.over_sla', { count: row.overSla }));
        else if (reason === 'pending_review') out.push(t('practice.dash.health.reason.pending_review', { count: row.submitted }));
        else if (reason === 'overdue_requests' && row.overdueRequests !== null) {
          out.push(t('practice.dash.health.reason.overdue_requests', { count: row.overdueRequests }));
        } else if (reason === 'open_requests' && row.openRequests !== null) {
          out.push(t('practice.dash.health.reason.open_requests', { count: row.openRequests }));
        } else if (reason === 'gst_overdue' || reason === 'gst_due_soon') out.push(t(`practice.dash.health.reason.${reason}`));
      }
      return out;
    }
    const cols: ColumnDef<PracticeDashboardClientRow, unknown>[] = [
      {
        id: 'client',
        header: t('practice.dash.health.columns.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <button
            type="button"
            disabled={opening !== null || contextStatus === 'syncing'}
            aria-label={t('practice.dash.health.open', { name: row.original.company.name })}
            onClick={(event) => {
              event.stopPropagation();
              void openBooks(row.original);
            }}
            className="block max-w-full truncate text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {row.original.company.name}
          </button>
        ),
      },
      {
        id: 'health',
        header: t('practice.dash.health.columns.health'),
        meta: { kind: 'status', mobile: 'subtitle' },
        cell: ({ row }) => <StatusChip tone={TONE[row.original.health]}>{t(`practice.dash.health.${row.original.health}`)}</StatusChip>,
      },
      {
        id: 'reasons',
        header: t('practice.dash.health.columns.reasons'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const lines = reasonText(row.original);
          return lines.length > 0 ? (
            <span className="text-sm text-text">{lines.join(' · ')}</span>
          ) : (
            <span className="text-sm text-text-muted">{t('practice.dash.health.noReasons')}</span>
          );
        },
      },
      {
        id: 'review',
        header: t('practice.dash.health.columns.review'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => new Intl.NumberFormat(i18n.language).format(row.original.submitted),
      },
    ];
    if (showRequests) {
      cols.push({
        id: 'requests',
        header: t('practice.dash.health.columns.requests'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => (row.original.openRequests === null ? '' : new Intl.NumberFormat(i18n.language).format(row.original.openRequests)),
      });
    }
    cols.push({
      id: 'activity',
      header: t('practice.dash.health.columns.activity'),
      meta: { kind: 'date', mobile: 'detail' },
      cell: ({ row }) => {
        const at = row.original.lastActivityAt;
        if (!at) return <span className="text-text-muted">{t('practice.dash.health.noActivity')}</span>;
        return <span title={formatDateTime(at)}>{formatRelative(at, i18n.language)}</span>;
      },
    });
    return cols;
  }, [t, i18n.language, showRequests, opening, contextStatus, openBooks]);

  if (isError) return <PracticeCardError label={title} onRetry={onRetry} />;
  if (!clients) {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-48 w-full" />
      </Card>
    );
  }
  if (clients.total === 0) {
    return (
      <Card className="p-4">
        <h3 className="text-base font-semibold text-text">{title}</h3>
        <EmptyState
          variant="inline"
          title={t('practice.dash.health.empty')}
          description={t('practice.dash.health.emptyHint')}
          action={canAdd ? (
            <Link to="/practice/clients" className={LINK}>
              {t('practice.dash.health.add')}
            </Link>
          ) : undefined}
        />
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text">{title}</h3>
          <p className="text-sm text-text-muted">{t('practice.dash.health.description')}</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {LEVELS.map((level) => (
            <li key={level}>
              <StatusChip tone={TONE[level]} size="md">
                {t('practice.dash.health.chipLabel', { label: t(`practice.dash.health.${level}`), count: clients[level] })}
              </StatusChip>
            </li>
          ))}
        </ul>
      </div>
      <DataTable
        tableId="dashboard.practice.clientHealth"
        density="compact"
        columns={columns}
        data={clients.rows}
        sort={null}
        onSortChange={() => undefined}
        getRowId={(row) => row.company.id}
        maxHeight="none"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
        <span className="text-text-muted">{t('practice.dash.health.showing', { shown: clients.rows.length, total: clients.total })}</span>
        <Link to="/practice/clients" className={LINK}>
          {t('practice.dash.health.viewAll')}
        </Link>
      </div>
    </Card>
  );
}
