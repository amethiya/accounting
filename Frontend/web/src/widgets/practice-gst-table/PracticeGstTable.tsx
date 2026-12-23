import type { PracticeGstReturnCell, PracticeGstStatusRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { MoreVertical } from 'lucide-react';
import { useMemo } from 'react';
import type { ReactNode } from 'react';

import { GstReturnStatusChip, formatGstPeriod } from '../../entities/gst/index.js';
import { htmlLang, useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import {
  BREAKPOINTS,
  Button,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  StatusChip,
  useMediaQuery,
} from '../../shared/ui/index.js';

/** Where a row action lands inside the client's books. */
export type PracticeGstTarget = 'home' | 'gst' | 'gstr1' | 'gstr3b';

export interface PracticeGstTableProps {
  rows: PracticeGstStatusRow[];
  loading: boolean;
  /** A client is being opened: every row action waits for it. */
  busy: boolean;
  openingId: string | null;
  onOpen: (row: PracticeGstStatusRow, target: PracticeGstTarget) => void;
  emptyState: ReactNode;
}

/** One return of one client: the status chip, then when it was filed, or when it is (or was) due. */
function ReturnCell({ cell }: { cell: PracticeGstReturnCell | null }) {
  const { t } = useGstTranslation();
  if (!cell) return <span className="text-text-subtle">—</span>;
  if (cell.overdue) {
    return (
      <span className="flex flex-col items-start gap-0.5">
        <StatusChip tone="danger">{t('gst:practice.overdue')}</StatusChip>
        <span className="text-xs font-medium tabular-nums text-danger">
          {t(cell.status === 'prepared' ? 'gst:practice.wasDuePrepared' : 'gst:practice.wasDue', { date: formatDate(cell.due) })}
        </span>
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-0.5">
      <GstReturnStatusChip status={cell.status} />
      <span className="text-xs tabular-nums text-text-muted">
        {cell.status === 'filed'
          ? cell.filedOn
            ? t('gst:returnStatus.filedOn', { date: formatDate(cell.filedOn) })
            : null
          : t('gst:returnStatus.due', { date: formatDate(cell.due) })}
      </span>
    </span>
  );
}

/** The board's rows (T-1915 D2): one client per row with both returns. A row click opens the client's GST page for that period. */
export function PracticeGstTable({ rows, loading, busy, openingId, onOpen, emptyState }: PracticeGstTableProps) {
  const { t, i18n } = useGstTranslation();
  const language = htmlLang(i18n.language);

  const columns = useMemo<ColumnDef<PracticeGstStatusRow, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('gst:practice.column.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex min-w-0 max-w-[20rem] flex-col">
            <span className="truncate font-medium text-text" title={row.original.company.name}>
              {row.original.company.name}
            </span>
            <span className="truncate text-xs font-normal tabular-nums text-text-muted">
              {row.original.registered ? row.original.company.gstin : t('gst:practice.noGstin')}
            </span>
          </span>
        ),
      },
      {
        id: 'frequency',
        header: t('gst:practice.column.frequency'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => {
          if (!row.original.registered) return <span className="text-text-subtle">—</span>;
          return row.original.frequency === 'quarterly'
            ? t('gst:practice.quarterly', { period: formatGstPeriod(row.original.period, language) })
            : t('gst:practice.monthly');
        },
      },
      {
        id: 'gstr1',
        header: t('gst:cards.gstr1.title'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => <ReturnCell cell={row.original.gstr1} />,
      },
      {
        id: 'gstr3b',
        header: t('gst:cards.gstr3b.title'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => <ReturnCell cell={row.original.gstr3b} />,
      },
      {
        id: 'activity',
        header: t('gst:practice.column.activity'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => {
          const at = row.original.lastActivityAt;
          if (!at) return <span className="text-text-subtle">—</span>;
          return (
            <span className="text-text-muted" title={formatDateTime(at)}>
              {formatRelative(at, i18n.language)}
            </span>
          );
        },
      },
    ],
    [t, i18n.language, language],
  );

  return (
    <DataTable
      tableId="practice.gst"
      columnChooser
      density="compact"
      columns={columns}
      data={rows}
      loading={loading}
      sort={null}
      onSortChange={() => undefined}
      getRowId={(row) => row.company.id}
      onRowClick={(row) => onOpen(row, row.registered ? 'gst' : 'home')}
      emptyState={emptyState}
      rowActions={(row) => <RowActions row={row} busy={busy} opening={openingId === row.company.id} onOpen={onOpen} />}
    />
  );
}

/** Desktop: one visible button plus a menu. Below `md` the table wraps this in its own menu, so the items come back bare. */
function RowActions({ row, busy, opening, onOpen }: { row: PracticeGstStatusRow; busy: boolean; opening: boolean; onOpen: PracticeGstTableProps['onOpen'] }) {
  const { t } = useGstTranslation();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const primary: PracticeGstTarget = row.registered ? 'gst' : 'home';
  const more: PracticeGstTarget[] = row.registered ? ['gstr1', 'gstr3b'] : [];
  const item = (target: PracticeGstTarget) => (
    <DropdownMenuItem key={target} disabled={busy} onSelect={() => onOpen(row, target)}>
      {t(`gst:practice.action.${target}`)}
    </DropdownMenuItem>
  );

  if (!isDesktop) return <>{[primary, ...more].map(item)}</>;
  return (
    <div className="flex items-center justify-end gap-1">
      <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy} loading={opening} onClick={() => onOpen(row, primary)}>
        {t(`gst:practice.action.${primary}`)}
      </Button>
      {more.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('gst:practice.action.menu', { name: row.company.name })}>
              <MoreVertical aria-hidden="true" className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">{more.map(item)}</DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
