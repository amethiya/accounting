import type { Engagement } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Briefcase, MoreVertical, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { EngagementStatusBadge, useEngagements } from '../../entities/engagement/index.js';
import { useReviewQueueClients } from '../../entities/review-queue/index.js';
import { AddClientSheet } from '../../features/add-practice-client/index.js';
import { AssignStaffDialog } from '../../features/assign-engagement-staff/index.js';
import { EndEngagementDialog } from '../../features/end-engagement/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import {
  Alert,
  ApiErrorState,
  BREAKPOINTS,
  Badge,
  Button,
  Can,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  PageContainer,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  StatusChip,
  cn,
  toast,
  useMediaQuery,
} from '../../shared/ui/index.js';

const SORT_KEYS = ['companyName', 'assignedAt', 'status'] as const;
const STATUS_FILTERS = ['all', 'active', 'ended', 'revoked'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];
const DEFAULT_STATUS: StatusFilter = 'active';
const STAFF_SHOWN = 3;

export interface PracticeClientListProps {
  firmId: string;
  firmName: string | null;
}

function statusOf(raw: string | undefined): StatusFilter {
  return (STATUS_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as StatusFilter) : DEFAULT_STATUS;
}

/**
 * The accountant's client list (T-0603 C): server-side search, status filter, sort and paging
 * (all in the URL), so it stays fast with hundreds of clients. Row actions are permission-gated
 * and fail closed: Add client (`company.create`), Assign staff (`users.edit`), End engagement
 * (`company.edit`); Open books switches into the client's company.
 */
export function PracticeClientList({ firmId, firmName }: PracticeClientListProps) {
  const { t } = useAppTranslation(['practice', 'common']);
  const { switchToCompany, status: contextStatus } = useActingContext();
  const canAssign = usePermission('users.edit');
  const canEnd = usePermission('company.edit');
  const canAdd = usePermission('company.create');
  const params = useListQueryParams({
    allowedSortKeys: SORT_KEYS,
    filterKeys: ['status'],
    defaultPageSize: 25,
  });
  const status = statusOf(params.filters.status);
  const query = useEngagements(firmId, {
    page: params.page,
    pageSize: params.pageSize,
    ...(params.search ? { search: params.search } : {}),
    ...(status !== 'all' ? { status } : {}),
    ...(params.sort ? { sort: `${params.sort.key}:${params.sort.dir}` } : {}),
  });

  // Waiting documents per client, from the review queue's client list (fail quiet: no review access shows a dash).
  const waiting = useReviewQueueClients('', true);
  const waitingByCompany = useMemo(() => new Map((waiting.data?.data ?? []).map((c) => [c.company.id, c.submittedCount] as const)), [waiting.data]);
  // Only clients with something waiting are listed, so an absent client has none, unless the list was cut short.
  const waitingComplete = waiting.data !== undefined && waiting.data.nextCursor === null;

  const [addOpen, setAddOpen] = useState(false);
  const [assigning, setAssigning] = useState<Engagement | null>(null);
  const [ending, setEnding] = useState<Engagement | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  async function openBooks(row: Engagement) {
    if (row.status !== 'active' || opening !== null) return;
    setOpening(row.id);
    try {
      await switchToCompany(row.companyId);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setOpening(null);
    }
  }

  const columns = useMemo<ColumnDef<Engagement, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('practice:clients.column.client'),
        meta: { sortKey: 'companyName', mobile: 'title' },
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-text">{row.original.companyName}</span>
            <span className="truncate text-xs tabular-nums text-text-muted">
              {row.original.companyGstin ?? t('practice:clients.noGstin')}
            </span>
          </div>
        ),
      },
      {
        id: 'status',
        header: t('practice:clients.column.status'),
        meta: { sortKey: 'status', mobile: 'detail' },
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-0.5">
            <EngagementStatusBadge status={row.original.status} />
            {row.original.status === 'revoked' ? (
              <span className="text-xs text-text-muted">{t('practice:clients.revokedHint')}</span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'staff',
        header: t('practice:clients.column.staff'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => <StaffAvatars staff={row.original.staff} />,
      },
      {
        id: 'waiting',
        header: t('practice:clients.column.waiting'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => {
          const count = waitingByCompany.get(row.original.companyId) ?? (waitingComplete ? 0 : null);
          if (count === null) return <span className="text-text-subtle">—</span>;
          if (count === 0) return <span className="text-text-muted">0</span>;
          return <StatusChip tone="info" dot={false}>{count}</StatusChip>;
        },
      },
      {
        id: 'managing',
        header: t('practice:clients.column.managing'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (row.original.isManagingFirm ? <Badge variant="info">{t('practice:clients.managing')}</Badge> : null),
      },
      {
        id: 'since',
        header: t('practice:clients.column.since'),
        meta: { kind: 'date', sortKey: 'assignedAt', mobile: 'detail' },
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.assignedAt)}</span>,
      },
    ],
    [t, waitingByCompany, waitingComplete],
  );

  const rows = query.data?.data ?? [];
  const visibilityAssigned = query.data?.visibility === 'assigned';
  const hasActiveFilters = params.search !== '' || params.filters.status !== undefined;
  const refining = query.isPlaceholderData;

  const emptyState = (() => {
    if (params.search) {
      return (
        <EmptyState
          title={t('practice:clients.empty.noResultsTitle', { search: params.search })}
          description={t('practice:clients.empty.noResultsBody')}
          action={
            <Button variant="secondary" onClick={params.clearFilters}>
              {t('common:actions.clearFilters')}
            </Button>
          }
        />
      );
    }
    if (hasActiveFilters) {
      return (
        <EmptyState
          title={t('practice:clients.empty.noFilterResultsTitle')}
          description={t('practice:clients.empty.noResultsBody')}
          action={
            <Button variant="secondary" onClick={params.clearFilters}>
              {t('common:actions.clearFilters')}
            </Button>
          }
        />
      );
    }
    if (visibilityAssigned) {
      return (
        <EmptyState
          title={t('practice:clients.empty.assignedTitle')}
          description={t('practice:clients.empty.assignedBody')}
        />
      );
    }
    return (
      <EmptyState
        title={t('practice:clients.empty.title')}
        description={t('practice:clients.empty.body')}
        action={
          <Can permission="company.create">
            <Button onClick={() => setAddOpen(true)}>{t('practice:clients.action.add')}</Button>
          </Can>
        }
      />
    );
  })();

  return (
    <PageContainer width="wide">
      <PageHeader
        title={t('practice:clients.title')}
        description={firmName ? t('practice:clients.description', { firm: firmName }) : t('practice:clients.descriptionNoFirm')}
        icon={Briefcase}
        primaryAction={
          canAdd ? (
            <Button onClick={() => setAddOpen(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('practice:clients.action.add')}
            </Button>
          ) : undefined
        }
      />

      {visibilityAssigned ? <Alert tone="info" title={t('practice:clients.assignedNote')} /> : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchInput
          value={params.searchInput}
          onChange={params.setSearchInput}
          placeholder={t('practice:clients.search')}
          aria-label={t('practice:clients.search')}
          className="w-full sm:w-72"
        />
        <SegmentedControl
          aria-label={t('practice:clients.statusLabel')}
          options={STATUS_FILTERS.map((value) => ({ value, label: t(`practice:clients.filter.${value}`) }))}
          value={status}
          onValueChange={(value) => params.setFilter('status', value === DEFAULT_STATUS ? null : value)}
        />
      </div>

      {query.isError && !query.data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('practice:clients.loadError')} />
      ) : (
        <>
          <div className={cn('overflow-hidden rounded-lg border border-border bg-surface shadow-card transition-opacity duration-fast ease-standard', refining && 'opacity-60')} aria-busy={refining}>
            <DataTable
              tableId="practice.clients"
              columnChooser
              density="compact"
              columns={columns}
              data={rows}
              loading={query.isPending}
              sort={params.sort}
              onSortChange={params.setSort}
              getRowId={(row) => row.id}
              onRowClick={(row) => void openBooks(row)}
              emptyState={emptyState}
              rowActions={(row) => (
                <ClientRowActions
                  row={row}
                  canAssign={canAssign}
                  canEnd={canEnd}
                  busy={opening !== null || contextStatus === 'syncing'}
                  opening={opening === row.id}
                  onOpen={() => void openBooks(row)}
                  onAssign={() => setAssigning(row)}
                  onEnd={() => setEnding(row)}
                />
              )}
            />
          </div>
          {rows.length > 0 && query.data ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </>
      )}

      {canAdd ? (
        <AddClientSheet
          open={addOpen}
          onOpenChange={setAddOpen}
          firmId={firmId}
          onCreated={(created) => {
            setAddOpen(false);
            // A new client shows at the top of the name-sorted list with the search cleared.
            params.clearFilters();
            toast({
              tone: 'success',
              title: t('practice:addClient.toast.added', { name: created.companyName }),
              action: { label: t('practice:addClient.toast.open'), onClick: () => void openBooks(created) },
            });
          }}
        />
      ) : null}
      {assigning ? (
        <AssignStaffDialog engagement={assigning} open onOpenChange={(open) => !open && setAssigning(null)} />
      ) : null}
      {ending ? <EndEngagementDialog engagement={ending} open onOpenChange={(open) => !open && setEnding(null)} /> : null}
    </PageContainer>
  );
}

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/** Assigned staff as overlapping initials avatars; the full names are in the tooltip and for screen readers. */
function StaffAvatars({ staff }: { staff: Engagement['staff'] }) {
  const { t } = useAppTranslation('practice');
  if (staff.length === 0) {
    return <span className="text-text-muted">{t('clients.staffNone')}</span>;
  }
  const shown = staff.slice(0, STAFF_SHOWN);
  const more = staff.length - shown.length;
  return (
    <div className="flex items-center" title={staff.map((m) => m.fullName).join(', ')}>
      <ul className="flex -space-x-2" aria-label={t('clients.column.staff')}>
        {shown.map((member) => (
          <li
            key={member.userId}
            className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-primary-subtle text-xs font-semibold text-primary"
          >
            <span aria-hidden="true">{initials(member.fullName)}</span>
            <span className="sr-only">{member.fullName}</span>
          </li>
        ))}
      </ul>
      {more > 0 ? <span className="ml-2 text-xs text-text-muted">{t('clients.staffMore', { count: more })}</span> : null}
    </div>
  );
}

interface ClientRowActionsProps {
  row: Engagement;
  canAssign: boolean;
  canEnd: boolean;
  busy: boolean;
  opening: boolean;
  onOpen: () => void;
  onAssign: () => void;
  onEnd: () => void;
}

/**
 * Desktop: an inline "Open books" button plus a "more" menu. Below `md` the table's card layout
 * already renders this inside its own menu, so the items are returned bare.
 */
function ClientRowActions({ row, canAssign, canEnd, busy, opening, onOpen, onAssign, onEnd }: ClientRowActionsProps) {
  const { t } = useAppTranslation('practice');
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const active = row.status === 'active';
  const showAssign = canAssign && active;
  const showEnd = canEnd && active;

  if (!isDesktop) {
    return (
      <>
        {active ? (
          <DropdownMenuItem disabled={busy} onSelect={onOpen}>
            {t('clients.action.open')}
          </DropdownMenuItem>
        ) : null}
        {showAssign ? <DropdownMenuItem onSelect={onAssign}>{t('clients.action.assign')}</DropdownMenuItem> : null}
        {showEnd ? (
          <DropdownMenuItem destructive onSelect={onEnd}>
            {t('clients.action.end')}
          </DropdownMenuItem>
        ) : null}
      </>
    );
  }

  return (
    <div className="flex items-center justify-end gap-1">
      {active ? (
        <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy} loading={opening} onClick={onOpen}>
          {t('clients.action.open')}
        </Button>
      ) : null}
      {showAssign || showEnd ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('clients.action.menu', { name: row.companyName })}>
              <MoreVertical aria-hidden="true" className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {showAssign ? <DropdownMenuItem onSelect={onAssign}>{t('clients.action.assign')}</DropdownMenuItem> : null}
            {showEnd ? (
              <DropdownMenuItem destructive onSelect={onEnd}>
                {t('clients.action.end')}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
