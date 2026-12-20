import { CLIENT_REQUEST_KINDS } from '@books/shared';
import type { ClientRequestKind, ClientRequestSummaryView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronDown, MessagesSquare, Paperclip } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import {
  RequestKindLabel,
  RequestStatusBadge,
  WaitingOnChip,
  otherSide,
  requestLinkLabel,
  requestRoute,
  useClientRequestCounts,
  useClientRequests,
  useRequestSide,
} from '../../entities/client-request/index.js';
import { RaiseRequestAction } from '../../features/raise-client-request/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useRequestsTranslation, enumLabel } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import {
  ApiErrorState,
  Button,
  Checkbox,
  DataTable,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SegmentedControl,
  StatusChip,
} from '../../shared/ui/index.js';

type Tab = 'mine' | 'theirs' | 'resolved' | 'all';
const TABS: readonly Tab[] = ['mine', 'theirs', 'resolved', 'all'];
const SEARCH_MIN = 2;

/** The kind filter: a popover of checkboxes (a request has one kind, so any ticked kind matches). */
function KindFilter({ value, onChange }: { value: readonly ClientRequestKind[]; onChange: (next: ClientRequestKind[]) => void }) {
  const { t } = useRequestsTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" aria-label={t('requests:filters.kind')}>
          {value.length > 0 ? t('requests:filters.kindCount', { count: value.length }) : t('requests:filters.kind')}
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-60 flex-col gap-1 p-2">
        {CLIENT_REQUEST_KINDS.map((kind) => (
          <Checkbox
            key={kind}
            checked={value.includes(kind)}
            onChange={(e) => onChange(e.target.checked ? [...value, kind] : value.filter((k) => k !== kind))}
            label={enumLabel(t, 'clientRequestKind', kind)}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}

/**
 * `/requests` (T-1811 D2/D3): what the accountant is waiting for (client side) or what the client still owes (practice
 * side). Tabs are worded from the viewer's side and show their own turn first; tab, filters and search live in the URL.
 */
export function RequestsPage() {
  const { t, i18n } = useRequestsTranslation();
  const navigate = useNavigate();
  const side = useRequestSide();
  const [params, setParams] = useSearchParams();
  const counts = useClientRequestCounts({ poll: true });

  // The default tab is the viewer's own turn when something waits for them, otherwise All.
  const tabParam = TABS.find((x) => x === params.get('tab'));
  const countsKnown = counts.data !== undefined || counts.isError;
  const tab: Tab = tabParam ?? (counts.data && counts.data.waitingOnMe > 0 ? 'mine' : 'all');

  const kinds = useMemo(
    () => (params.get('kind') ?? '').split(',').filter((k): k is ClientRequestKind => (CLIENT_REQUEST_KINDS as readonly string[]).includes(k)),
    [params],
  );
  const overdue = params.get('overdue') === '1';

  const [searchText, setSearchText] = useState(params.get('q') ?? '');
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const search = debounced.length >= SEARCH_MIN ? debounced : '';
  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (search) next.set('q', search);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [search, setParams]);

  function patch(change: (next: URLSearchParams) => void, replace = false) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        change(next);
        return next;
      },
      { replace },
    );
  }

  const tabQuery = {
    mine: { status: ['open'], waitingOn: side },
    theirs: { status: ['open'], waitingOn: otherSide(side) },
    resolved: { status: ['resolved'] },
    all: {},
  } as const satisfies Record<Tab, { status?: readonly ['open'] | readonly ['resolved']; waitingOn?: 'client' | 'practice' }>;
  const list = useClientRequests(
    {
      ...tabQuery[tab],
      ...(kinds.length > 0 ? { kind: kinds } : {}),
      ...(overdue ? { overdue: true } : {}),
      ...(search ? { search } : {}),
      sort: 'lastActivity:desc',
    },
    { enabled: countsKnown },
  );

  const tabLabel = (id: 'mine' | 'theirs', count: number | undefined) => {
    const base = t(`requests:tabs.${side}.${id}`);
    return count === undefined ? base : t('requests:tabs.withCount', { label: base, count });
  };
  const options = [
    { value: 'mine', label: tabLabel('mine', counts.data?.waitingOnMe) },
    { value: 'theirs', label: tabLabel('theirs', counts.data?.waitingOnOther) },
    { value: 'resolved', label: t('requests:tabs.resolved') },
    { value: 'all', label: t('requests:tabs.all') },
  ];

  const filtering = search !== '' || kinds.length > 0 || overdue;
  const clearAll = () => {
    setSearchText('');
    patch((next) => {
      next.delete('q');
      next.delete('kind');
      next.delete('overdue');
    });
  };
  const chips = [
    ...kinds.map((kind) => ({
      key: `kind-${kind}`,
      label: enumLabel(t, 'clientRequestKind', kind),
      onRemove: () => patch((next) => (kinds.length > 1 ? next.set('kind', kinds.filter((k) => k !== kind).join(',')) : next.delete('kind'))),
    })),
    ...(overdue ? [{ key: 'overdue', label: t('requests:filters.overdue'), onRemove: () => patch((next) => next.delete('overdue')) }] : []),
  ];

  const columns = useMemo<ColumnDef<ClientRequestSummaryView, unknown>[]>(
    () => [
      {
        id: 'request',
        header: t('requests:table.request'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <div className="max-w-[24rem] min-w-0">
            <div className="truncate text-xs tabular-nums text-text-muted">{row.original.ref}</div>
            <div className="truncate font-medium text-text">{row.original.title}</div>
            {row.original.link ? <div className="truncate text-xs text-text-muted">{requestLinkLabel(t, row.original.link)}</div> : null}
          </div>
        ),
      },
      { id: 'kind', header: t('requests:table.kind'), meta: { mobile: 'subtitle' }, cell: ({ row }) => <RequestKindLabel kind={row.original.kind} /> },
      {
        id: 'waitingOn',
        header: t('requests:table.waitingOn'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => <WaitingOnChip waitingOn={row.original.waitingOn} status={row.original.status} />,
      },
      {
        id: 'due',
        header: t('requests:table.due'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) =>
          row.original.dueOn ? (
            <span className={`inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums ${row.original.overdue && row.original.status === 'open' ? 'font-medium text-danger' : ''}`}>
              {formatDate(row.original.dueOn)}
              {row.original.overdue && row.original.status === 'open' ? (
                <StatusChip tone="danger" dot={false}>
                  {t('requests:overdue')}
                </StatusChip>
              ) : null}
            </span>
          ) : (
            <span className="text-text-subtle">{t('requests:table.noDue')}</span>
          ),
      },
      {
        id: 'activity',
        header: t('requests:table.lastActivity'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums text-text-muted" title={formatDateTime(row.original.lastActivityAt)}>
            {formatRelative(row.original.lastActivityAt, i18n.language)}
          </span>
        ),
      },
      {
        id: 'files',
        header: t('requests:table.files'),
        meta: { kind: 'number', mobile: 'hidden' },
        cell: ({ row }) =>
          row.original.fileCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs tabular-nums text-text-muted">
              <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
              {row.original.fileCount}
              <span className="sr-only">{t('requests:table.fileCount', { count: row.original.fileCount })}</span>
            </span>
          ) : null,
      },
      { id: 'status', header: t('requests:table.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <RequestStatusBadge status={row.original.status} /> },
    ],
    [t, i18n.language],
  );

  const loading = !countsKnown || list.isLoading;
  const empty = filtering ? (
    <EmptyState variant="search" title={t('requests:empty.filtered')} action={<Button type="button" variant="outline" onClick={clearAll}>{t('requests:filters.clearAll')}</Button>} />
  ) : tab === 'all' ? (
    <EmptyState icon={MessagesSquare} title={t(`requests:empty.all.${side}`)} description={t(`requests:empty.allHint.${side}`)} />
  ) : (
    <EmptyState icon={MessagesSquare} title={t(`requests:empty.${tab}.${side}`)} />
  );

  return (
    <PageContainer width="wide">
      <PageHeader
        title={t('requests:title')}
        description={t(`requests:description.${side}`)}
        icon={MessagesSquare}
        actions={
          <RaiseRequestAction
            open={params.get('new') === '1' ? true : undefined}
            onOpenChange={(next) => {
              if (!next) patch((p) => p.delete('new'), true);
            }}
          />
        }
      />
      <SegmentedControl aria-label={t('requests:tabs.label')} options={options} value={tab} onValueChange={(value) => patch((next) => next.set('tab', value))} />
      <FilterBar
        search={{ value: searchText, onChange: setSearchText, placeholder: t('requests:filters.searchPlaceholder') }}
        chips={chips}
        onClearAll={clearAll}
        resultCount={!loading && !list.error ? t('requests:filters.results', { count: list.total }) : undefined}
      >
        <KindFilter value={kinds} onChange={(next) => patch((p) => (next.length > 0 ? p.set('kind', next.join(',')) : p.delete('kind')))} />
        <Checkbox checked={overdue} onChange={(e) => patch((p) => (e.target.checked ? p.set('overdue', '1') : p.delete('overdue')))} label={t('requests:filters.overdue')} />
      </FilterBar>

      {list.error ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('requests:what')} />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-lg border border-border bg-surface shadow-card">
            <DataTable
              tableId="requests.list"
              density="compact"
              columns={columns}
              data={list.rows}
              loading={loading}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.id}
              onRowClick={(row) => void navigate(requestRoute(row.id))}
              emptyState={empty}
            />
          </div>
          {!loading && list.rows.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
              <span aria-live="polite">{t('requests:table.loaded', { count: list.rows.length })}</span>
              {list.hasNextPage ? (
                <Button type="button" variant="outline" size="sm" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {t('requests:table.loadMore')}
                </Button>
              ) : (
                <span>{t('requests:table.end')}</span>
              )}
            </div>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
