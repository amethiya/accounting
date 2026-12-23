import { TASK_CLIENT_FILTERS, TASK_DUE_SOON_DAYS } from '@books/shared';
import type { TaskClientRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { AlarmClock, CalendarClock, CircleHelp, UserRoundX, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { TasksNavState } from './TasksPage.js';
import { TaskDue, clientTasksRoute, useTaskClients, useTaskSummary } from '../../entities/firm-task/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { translateApiError, useTasksTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, DataTable, DropdownMenuItem, EmptyState, FilterBar, Pagination, RowActionsMenu, Select, StatCard, StatusChip, cn, toast } from '../../shared/ui/index.js';
import type { StatusChipTone } from '../../shared/ui/index.js';

type Show = (typeof TASK_CLIENT_FILTERS)[number];
const SEARCH_MIN = 2;
const PAGE_SIZE_MAX = 100;
const ACTIVE_CARD = 'ring-2 ring-primary';
const CARDS = [
  { show: 'overdue', icon: AlarmClock },
  { show: 'soon', icon: CalendarClock },
  { show: 'unassigned', icon: UserRoundX },
  { show: 'none', icon: CircleHelp },
] as const;

/** A figure that stands out only when there is something to do; "—" when this person may not see it. */
function Count({ value, tone }: { value: number | null; tone?: StatusChipTone }) {
  if (value === null) return <span className="text-text-subtle">—</span>;
  if (value === 0 || !tone) return <span className={cn('tabular-nums', value === 0 && 'text-text-subtle')}>{value}</span>;
  return (
    <StatusChip tone={tone} dot={false} className="tabular-nums">
      {value}
    </StatusChip>
  );
}

/** `/practice/tasks/clients` (T-2612): one row for every client the person can reach, the ones that need attention first. */
export function EveryClientPage() {
  const { t } = useTasksTranslation();
  const navigate = useNavigate();
  const { switchToCompany, status: contextStatus } = useActingContext();
  const summary = useTaskSummary();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show', 'order'], defaultPageSize: 50 });
  const show: Show = TASK_CLIENT_FILTERS.find((x) => x === params.filters.show) ?? 'all';
  const order = params.filters.order === 'name' ? 'name' : 'urgency';
  const search = params.search.length >= SEARCH_MIN ? params.search : '';
  const query = useTaskClients({ show, sort: order, page: params.page, pageSize: Math.min(params.pageSize, PAGE_SIZE_MAX), ...(search ? { search } : {}) });
  const [opening, setOpening] = useState(false);

  const openTasks = (row: TaskClientRow, create = false) => {
    const state: TasksNavState = { client: { id: row.company.id, name: row.company.name } };
    void navigate(clientTasksRoute(row.company.id, create), { state });
  };

  async function openBooks(row: TaskClientRow) {
    setOpening(true);
    try {
      await switchToCompany(row.company.id);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setOpening(false);
    }
  }

  const columns = useMemo<ColumnDef<TaskClientRow, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('tasks:col.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <div className="flex min-w-0 max-w-[18rem] flex-col">
            <span className="truncate font-medium text-text" title={row.original.company.name}>
              {row.original.company.name}
            </span>
            <span className="truncate text-xs tabular-nums text-text-muted">{row.original.company.gstin ?? t('tasks:clients.noGstin')}</span>
          </div>
        ),
      },
      {
        id: 'next',
        header: t('tasks:clients.col.next'),
        meta: { mobile: 'detail' },
        cell: ({ row }) =>
          row.original.next ? (
            <div className="flex min-w-0 max-w-[18rem] flex-col gap-0.5">
              <TaskDue dueOn={row.original.next.dueOn} overdue={row.original.next.overdue} />
              <span className="truncate text-xs text-text-muted" title={row.original.next.title}>
                {row.original.next.title}
              </span>
            </div>
          ) : (
            <span className="text-text-subtle">{t(row.original.open > 0 ? 'tasks:clients.noDates' : 'tasks:clients.noTasks')}</span>
          ),
      },
      { id: 'overdue', header: t('tasks:clients.col.overdue'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => <Count value={row.original.overdue} tone="danger" /> },
      { id: 'soon', header: t('tasks:clients.col.soon'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => <Count value={row.original.dueSoon} tone="warning" /> },
      { id: 'open', header: t('tasks:clients.col.open'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => <Count value={row.original.open} /> },
      { id: 'unassigned', header: t('tasks:clients.col.unassigned'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => <Count value={row.original.unassigned} tone="info" /> },
      { id: 'done', header: t('tasks:clients.col.done'), meta: { kind: 'number', mobile: 'hidden' }, cell: ({ row }) => <Count value={row.original.doneThisMonth} /> },
      { id: 'review', header: t('tasks:clients.col.review'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => <Count value={row.original.toReview} tone="info" /> },
      { id: 'requests', header: t('tasks:clients.col.requests'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => <Count value={row.original.openRequests} tone="info" /> },
      {
        id: 'staff',
        header: t('tasks:clients.col.staff'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const names = row.original.staff.map((s) => s.name).join(', ');
          return names ? (
            <span className="block max-w-[14rem] truncate" title={names}>
              {names}
            </span>
          ) : (
            <span className="text-text-subtle">{t('tasks:clients.noStaff')}</span>
          );
        },
      },
    ],
    [t],
  );

  const totals = query.data?.totals;
  const rows = query.data?.data ?? [];
  const filtering = search !== '' || show !== 'all';
  const canCreate = summary.data?.can.create === true;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {CARDS.map((card) => (
          <StatCard
            key={card.show}
            label={t(`tasks:clients.card.${card.show}.label`)}
            description={t(`tasks:clients.card.${card.show}.hint`, { days: TASK_DUE_SOON_DAYS })}
            icon={card.icon}
            value={totals ? totals[card.show] : '—'}
            loading={query.isPending}
            onClick={() => params.setFilter('show', show === card.show ? null : card.show)}
            className={show === card.show ? ACTIVE_CARD : ''}
          />
        ))}
      </div>

      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('tasks:clients.search') }}
        chips={show !== 'all' ? [{ key: 'show', label: t(`tasks:clients.card.${show}.label`), onRemove: () => params.setFilter('show', null) }] : []}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('tasks:clients.count', { count: query.data.total }) : undefined}
      >
        <div className="w-56">
          <Select
            aria-label={t('tasks:clients.orderLabel')}
            options={(['urgency', 'name'] as const).map((value) => ({ value, label: t(`tasks:clients.order.${value}`) }))}
            value={order}
            onValueChange={(value) => params.setFilter('order', value === 'name' ? 'name' : null)}
          />
        </div>
      </FilterBar>

      {query.isError && !query.data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tasks:what.clients')} />
      ) : (
        <>
          <div className={cn('rounded-lg border border-border bg-surface shadow-card', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isPlaceholderData}>
            <DataTable
              tableId="practice.tasks.clients"
              columnChooser
              stickyFirstColumn
              density="compact"
              columns={columns}
              data={rows}
              loading={query.isPending}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.company.id}
              onRowClick={(row) => openTasks(row)}
              rowActions={(row) => (
                <RowActionsMenu label={t('tasks:action.menu', { name: row.company.name })}>
                  <DropdownMenuItem onSelect={() => openTasks(row)}>{t('tasks:clients.action.tasks')}</DropdownMenuItem>
                  {canCreate ? <DropdownMenuItem onSelect={() => openTasks(row, true)}>{t('tasks:action.new')}</DropdownMenuItem> : null}
                  <DropdownMenuItem disabled={opening || contextStatus === 'syncing'} onSelect={() => void openBooks(row)}>
                    {t('tasks:clients.action.books')}
                  </DropdownMenuItem>
                </RowActionsMenu>
              )}
              emptyState={
                filtering ? (
                  <EmptyState
                    variant="search"
                    title={t(show !== 'all' && !search ? 'tasks:clients.empty.card' : 'tasks:clients.empty.filtered')}
                    action={
                      <Button type="button" variant="outline" onClick={params.clearFilters}>
                        {t('common:actions.clearFilters')}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState icon={Users} title={t('tasks:clients.empty.title')} description={t('tasks:clients.empty.hint')} />
                )
              }
            />
          </div>
          {rows.length > 0 && query.data ? (
            <Pagination page={query.data.page} pageSize={query.data.pageSize} total={query.data.total} totalPages={query.data.totalPages} onPageChange={params.setPage} onPageSizeChange={params.setPageSize} />
          ) : null}
        </>
      )}
    </div>
  );
}
