import type { PracticeClientSummaryRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { MoreVertical } from 'lucide-react';
import { useMemo } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';

import { clientTasksRoute } from '../../entities/firm-task/index.js';
import { PracticeGstReturn, formatGstPeriod, periodRoute } from '../../entities/gst/index.js';
import { CLIENT_HEALTH_TONE, useClientHealthReasons } from '../../entities/practice-client/index.js';
import { htmlLang, useAppTranslation } from '../../shared/i18n/index.js';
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

export const CLIENT_STATEMENTS_PATH = '/statement/uploads';

export interface PracticeClientTableProps {
  rows: PracticeClientSummaryRow[];
  loading: boolean;
  /** A client is being opened: every action that opens one waits for it. */
  busy: boolean;
  openingId: string | null;
  /** Opens the client's books, on `landing` when given. */
  onOpen: (row: PracticeClientSummaryRow, landing?: string) => void;
  /** Left out when the caller may not export. */
  onExport?: ((row: PracticeClientSummaryRow) => void) | undefined;
  emptyState: ReactNode;
}

const LINK = 'font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

/** A link inside a row must not also open the row. */
const stop = { onClick: (event: SyntheticEvent) => event.stopPropagation(), onKeyDown: (event: SyntheticEvent) => event.stopPropagation() };

function Dash() {
  return <span className="text-text-subtle">—</span>;
}

/** How many are open, with a link to them, and how many of those are late. */
function CountCell({ count, late, to, label }: { count: number; late: string | null; to: string; label: string }) {
  if (count === 0) return <span className="tabular-nums text-text-subtle">0</span>;
  return (
    <span className="flex flex-col items-end">
      <Link to={to} aria-label={label} className={`${LINK} tabular-nums`} {...stop}>
        {count}
      </Link>
      {late ? <span className="whitespace-nowrap text-xs font-medium tabular-nums text-danger">{late}</span> : null}
    </span>
  );
}

function StatementsCell({ row, busy, onOpen }: { row: PracticeClientSummaryRow; busy: boolean; onOpen: () => void }) {
  const { t } = useAppTranslation('clientOverview');
  const s = row.statements;
  if (!s) return <Dash />;
  if (s.accounts === 0) return <span className="text-text-muted">{t('statements.noAccounts')}</span>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="whitespace-nowrap tabular-nums">{s.coveredTo ? t('statements.upTo', { date: formatDate(s.coveredTo) }) : t('statements.none')}</span>
      {s.coveredTo && s.accountsWithout > 0 ? <span className="text-xs text-text-muted">{t('statements.without', { count: s.accountsWithout })}</span> : null}
      {s.reading > 0 ? <span className="text-xs text-text-muted">{t('statements.reading', { count: s.reading })}</span> : null}
      {s.attention > 0 ? (
        <button
          type="button"
          disabled={busy}
          className={`${LINK} text-left text-xs`}
          onKeyDown={stop.onKeyDown}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          {t('statements.attention', { count: s.attention })}
        </button>
      ) : null}
    </span>
  );
}

function YearEndCell({ yearEnd }: { yearEnd: PracticeClientSummaryRow['yearEnd'] }) {
  const { t } = useAppTranslation('clientOverview');
  const tone = yearEnd.status === 'closed' ? 'success' : yearEnd.status === 'open' && yearEnd.ended ? 'warning' : 'neutral';
  return (
    <span className="flex flex-col items-start gap-0.5">
      <StatusChip tone={tone}>{t(`yearEnd.${yearEnd.status}`)}</StatusChip>
      <span className="text-xs tabular-nums text-text-muted">{yearEnd.label}</span>
    </span>
  );
}

/** One row per client with the state of all their work (T-2621). A dash means the caller may not see that part, or it does not apply. */
export function PracticeClientTable({ rows, loading, busy, openingId, onOpen, onExport, emptyState }: PracticeClientTableProps) {
  const { t, i18n } = useAppTranslation('clientOverview');
  const reasonText = useClientHealthReasons();
  const language = htmlLang(i18n.language);

  const columns = useMemo<ColumnDef<PracticeClientSummaryRow, unknown>[]>(() => {
    const gstColumn = (key: 'gstr1' | 'gstr3b'): ColumnDef<PracticeClientSummaryRow, unknown> => ({
      id: key,
      header: t(`col.${key}`),
      meta: { kind: 'status', mobile: 'detail' },
      cell: ({ row }) => {
        const gst = row.original.gst;
        if (!gst?.[key]) return <Dash />;
        return (
          <span title={formatGstPeriod(gst.period, language)}>
            <PracticeGstReturn cell={gst[key]} />
          </span>
        );
      },
    });
    return [
      {
        id: 'client',
        header: t('col.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex min-w-0 max-w-[16rem] flex-col">
            <span className="truncate font-medium text-text" title={row.original.company.name}>
              {row.original.company.name}
            </span>
            <span className="truncate text-xs font-normal tabular-nums text-text-muted">{row.original.company.gstin ?? t('noGstin')}</span>
          </span>
        ),
      },
      {
        id: 'health',
        header: t('col.health'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => {
          const { health, reasons, review, requests, tasks } = row.original;
          const why = reasonText(reasons, {
            submitted: review.waiting,
            overSla: review.late,
            openRequests: requests?.open ?? null,
            overdueRequests: requests?.overdue ?? null,
            overdueTasks: tasks?.overdue ?? null,
          });
          return (
            <span className="flex max-w-[16rem] flex-col items-start gap-0.5">
              <StatusChip tone={CLIENT_HEALTH_TONE[health]}>{t(`show.${health}`)}</StatusChip>
              {why.length > 0 ? <span className="text-xs text-text-muted">{why.join(' · ')}</span> : null}
            </span>
          );
        },
      },
      {
        id: 'review',
        header: t('col.review'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => {
          const { company, review } = row.original;
          return (
            <CountCell
              count={review.waiting}
              late={review.late > 0 ? t('late', { count: review.late }) : null}
              to={`/practice/review?client=${company.id}`}
              label={t('link.review', { name: company.name, count: review.waiting })}
            />
          );
        },
      },
      {
        id: 'requests',
        header: t('col.requests'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => {
          const { company, requests } = row.original;
          if (!requests) return <Dash />;
          return (
            <CountCell
              count={requests.open}
              late={requests.overdue > 0 ? t('late', { count: requests.overdue }) : null}
              to={`/practice/requests?client=${company.id}&waitingOn=all`}
              label={t('link.requests', { name: company.name, count: requests.open })}
            />
          );
        },
      },
      {
        id: 'tasks',
        header: t('col.tasks'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => {
          const { company, tasks } = row.original;
          if (!tasks) return <Dash />;
          return (
            <CountCell
              count={tasks.open}
              late={tasks.overdue > 0 ? t('late', { count: tasks.overdue }) : null}
              to={clientTasksRoute(company.id)}
              label={t('link.tasks', { name: company.name, count: tasks.open })}
            />
          );
        },
      },
      gstColumn('gstr1'),
      gstColumn('gstr3b'),
      {
        id: 'statements',
        header: t('col.statements'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => <StatementsCell row={row.original} busy={busy} onOpen={() => onOpen(row.original, CLIENT_STATEMENTS_PATH)} />,
      },
      { id: 'yearEnd', header: t('col.yearEnd'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <YearEndCell yearEnd={row.original.yearEnd} /> },
      {
        id: 'staff',
        header: t('col.staff'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const names = row.original.staff.map((person) => person.name);
          if (names.length === 0) return <span className="text-text-muted">{t('noStaff')}</span>;
          return (
            <span className="block max-w-[10rem] truncate" title={names.join(', ')}>
              {names.join(', ')}
            </span>
          );
        },
      },
      {
        id: 'activity',
        header: t('col.activity'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => {
          const at = row.original.lastActivityAt;
          if (!at) return <Dash />;
          return (
            <span className="text-text-muted" title={formatDateTime(at)}>
              {formatRelative(at, i18n.language)}
            </span>
          );
        },
      },
    ];
  }, [t, i18n.language, language, reasonText, busy, onOpen]);

  return (
    <DataTable
      tableId="practice.overview"
      columnChooser
      stickyFirstColumn
      density="compact"
      columns={columns}
      data={rows}
      loading={loading}
      sort={null}
      onSortChange={() => undefined}
      getRowId={(row) => row.company.id}
      onRowClick={(row) => onOpen(row)}
      emptyState={emptyState}
      rowActions={(row) => <RowActions row={row} busy={busy} opening={openingId === row.company.id} onOpen={onOpen} onExport={onExport} />}
    />
  );
}

/** Desktop: one visible button plus a menu. Below `md` the table wraps this in its own menu, so the items come back bare. */
function RowActions({ row, busy, opening, onOpen, onExport }: { row: PracticeClientSummaryRow; busy: boolean; opening: boolean } & Pick<PracticeClientTableProps, 'onOpen' | 'onExport'>) {
  const { t } = useAppTranslation('clientOverview');
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const { gst } = row;
  const more = (
    <>
      {gst ? (
        <DropdownMenuItem disabled={busy} onSelect={() => onOpen(row, periodRoute('/gst', gst.period))}>
          {t('action.gst')}
        </DropdownMenuItem>
      ) : null}
      {row.statements ? (
        <DropdownMenuItem disabled={busy} onSelect={() => onOpen(row, CLIENT_STATEMENTS_PATH)}>
          {t('action.statements')}
        </DropdownMenuItem>
      ) : null}
      {onExport ? <DropdownMenuItem onSelect={() => onExport(row)}>{t('action.export')}</DropdownMenuItem> : null}
    </>
  );
  if (!isDesktop) {
    return (
      <>
        <DropdownMenuItem disabled={busy} onSelect={() => onOpen(row)}>
          {t('action.open')}
        </DropdownMenuItem>
        {more}
      </>
    );
  }
  return (
    <div className="flex items-center justify-end gap-1">
      <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy} loading={opening} onClick={() => onOpen(row)}>
        {t('action.open')}
      </Button>
      {gst || row.statements || onExport ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('action.menu', { name: row.company.name })}>
              <MoreVertical aria-hidden="true" className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">{more}</DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
