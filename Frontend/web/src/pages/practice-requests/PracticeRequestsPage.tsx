import { CLIENT_REQUEST_KINDS } from '@books/shared';
import type { ClientRequestKind, PracticeClientRequestRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCheck, ChevronDown, Clock, Hourglass, MessagesSquare, Paperclip } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import {
  RequestKindLabel,
  RequestStatusBadge,
  WaitingOnChip,
  practiceRequestRoute,
  requestLinkLabel,
  usePracticeClientRequestClients,
  usePracticeClientRequestSummary,
  usePracticeClientRequests,
} from '../../entities/client-request/index.js';
import { RaiseRequestAction } from '../../features/raise-client-request/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { enumLabel, useRequestsTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import {
  ApiErrorState,
  Button,
  Checkbox,
  Combobox,
  DataTable,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  StatCard,
  StatusChip,
} from '../../shared/ui/index.js';

type WaitingFilter = 'all' | 'practice' | 'client';
const WAITING_VALUES: readonly WaitingFilter[] = ['all', 'practice', 'client'];
const SEARCH_MIN = 2;

/** What a row click carries to the request page: the client (for its header) and the rows after it (for "Next answered request"). */
export interface PracticeRequestNavState {
  company?: { id: string; name: string };
  queue?: { companyId: string; id: string }[];
  /** The list's own query string, so the back link returns to the same filter. */
  from?: string;
}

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

const ACTIVE_CARD = 'ring-2 ring-primary';

/**
 * `/practice/requests` (T-1813 D2): every open client request across the clients the caller can reach, starting with
 * what clients have answered. The stat cards, filters and search all live in the URL, so a card link from the practice
 * home (`?waitingOn=practice`, `?overdue=1`) lands on the same view.
 */
export function PracticeRequestsPage() {
  const { t, i18n } = useRequestsTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const summary = usePracticeClientRequestSummary({ poll: true });
  const facet = usePracticeClientRequestClients();

  const summaryKnown = summary.data !== undefined || summary.isError;
  const waitingParam = WAITING_VALUES.find((x) => x === params.get('waitingOn'));
  // Default view: what clients answered when anything waits for the firm, otherwise all open requests.
  const waitingOn: WaitingFilter = waitingParam ?? (summary.data && summary.data.waitingOnPractice > 0 ? 'practice' : 'all');
  const overdue = params.get('overdue') === '1';
  const clientId = params.get('client');
  const kinds = useMemo(
    () => (params.get('kind') ?? '').split(',').filter((k): k is ClientRequestKind => (CLIENT_REQUEST_KINDS as readonly string[]).includes(k)),
    [params],
  );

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

  function patch(change: (next: URLSearchParams) => void) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      change(next);
      return next;
    });
  }

  const list = usePracticeClientRequests(
    {
      status: ['open'],
      ...(waitingOn !== 'all' ? { waitingOn } : {}),
      ...(clientId ? { companyId: clientId } : {}),
      ...(kinds.length > 0 ? { kind: kinds } : {}),
      ...(overdue ? { overdue: true } : {}),
      ...(search ? { search } : {}),
      sort: 'lastActivity:desc',
    },
    { enabled: summaryKnown },
  );

  const counts = summary.data;
  const cardState = overdue ? 'overdue' : waitingOn === 'practice' ? 'answered' : waitingOn === 'client' ? 'waiting' : null;
  const pickCard = (card: 'answered' | 'waiting' | 'overdue') =>
    patch((next) => {
      if (cardState === card) {
        // Clicking the active card again shows everything open.
        next.set('waitingOn', 'all');
        next.delete('overdue');
        return;
      }
      if (card === 'overdue') {
        next.set('waitingOn', 'all');
        next.set('overdue', '1');
      } else {
        next.set('waitingOn', card === 'answered' ? 'practice' : 'client');
        next.delete('overdue');
      }
    });

  const clients = useMemo(() => facet.data?.clients ?? [], [facet.data]);
  const clientOptions = useMemo(
    () =>
      clients.map((c) => ({
        value: c.companyId,
        label: c.name,
        hint: t('requests:practice.filters.clientCounts', { answered: c.waitingOnPractice, waiting: c.waitingOnClient }),
      })),
    [clients, t],
  );
  const waitingOptions = WAITING_VALUES.map((value) => ({ value, label: t(`requests:practice.filters.waiting.${value}`) }));

  const filtering = search !== '' || kinds.length > 0 || overdue || clientId !== null;
  const clearAll = () => {
    setSearchText('');
    patch((next) => {
      next.delete('q');
      next.delete('kind');
      next.delete('overdue');
      next.delete('client');
    });
  };
  const clientName = (id: string) => clients.find((c) => c.companyId === id)?.name ?? t('requests:practice.filters.clientUnknown');
  const chips = [
    ...(clientId ? [{ key: 'client', label: clientName(clientId), onRemove: () => patch((next) => next.delete('client')) }] : []),
    ...kinds.map((kind) => ({
      key: `kind-${kind}`,
      label: enumLabel(t, 'clientRequestKind', kind),
      onRemove: () => patch((next) => (kinds.length > 1 ? next.set('kind', kinds.filter((k) => k !== kind).join(',')) : next.delete('kind'))),
    })),
    ...(overdue ? [{ key: 'overdue', label: t('requests:filters.overdue'), onRemove: () => patch((next) => next.delete('overdue')) }] : []),
  ];

  const open = (row: PracticeClientRequestRow) => {
    const state: PracticeRequestNavState = {
      company: row.company,
      queue: list.rows.map((r) => ({ companyId: r.company.id, id: r.id })),
      from: location.search,
    };
    void navigate(practiceRequestRoute(row.company.id, row.id), { state });
  };

  const columns = useMemo<ColumnDef<PracticeClientRequestRow, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('requests:practice.table.client'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => (
          <span className="block max-w-[14rem] truncate font-medium text-text" title={row.original.company.name}>
            {row.original.company.name}
          </span>
        ),
      },
      {
        id: 'request',
        header: t('requests:table.request'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <div className="max-w-[24rem] min-w-0">
            <div className="truncate text-xs tabular-nums text-text-muted">{row.original.ref}</div>
            <div className="truncate font-medium text-text" title={row.original.title}>
              {row.original.title}
            </div>
            {row.original.link ? <div className="truncate text-xs text-text-muted">{requestLinkLabel(t, row.original.link)}</div> : null}
          </div>
        ),
      },
      { id: 'kind', header: t('requests:table.kind'), meta: { mobile: 'detail' }, cell: ({ row }) => <RequestKindLabel kind={row.original.kind} /> },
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

  const loading = !summaryKnown || list.isLoading;
  const empty = filtering ? (
    <EmptyState variant="search" title={t('requests:empty.filtered')} action={<Button type="button" variant="outline" onClick={clearAll}>{t('requests:filters.clearAll')}</Button>} />
  ) : waitingOn === 'practice' ? (
    <EmptyState icon={CheckCheck} title={t('requests:practice.empty.answered')} description={t('requests:practice.empty.answeredHint')} />
  ) : waitingOn === 'client' ? (
    <EmptyState icon={Hourglass} title={t('requests:practice.empty.waiting')} />
  ) : (
    <EmptyState icon={MessagesSquare} title={t('requests:practice.empty.all')} description={t('requests:practice.empty.allHint')} />
  );

  return (
    <PageContainer width="wide">
      <PageHeader
        title={t('requests:practice.title')}
        description={t('requests:practice.description')}
        icon={MessagesSquare}
        actions={
          <RaiseRequestAction
            initialKind="document"
            open={params.get('new') === '1' ? true : undefined}
            onOpenChange={(next) => {
              if (!next) patch((p) => p.delete('new'));
            }}
          />
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard tone="success"
          label={t('requests:practice.stats.answered')}
          icon={CheckCheck}
          description={t('requests:practice.stats.answeredHint')}
          value={counts ? counts.waitingOnPractice : '—'}
          loading={!counts && !summary.isError}
          onClick={() => pickCard('answered')}
          className={cardState === 'answered' ? ACTIVE_CARD : ''}
        />
        <StatCard tone="info"
          label={t('requests:practice.stats.waiting')}
          icon={Hourglass}
          description={t('requests:practice.stats.waitingHint')}
          value={counts ? counts.waitingOnClient : '—'}
          loading={!counts && !summary.isError}
          onClick={() => pickCard('waiting')}
          className={cardState === 'waiting' ? ACTIVE_CARD : ''}
        />
        <StatCard tone="danger"
          label={t('requests:practice.stats.overdue')}
          icon={Clock}
          description={t('requests:practice.stats.overdueHint')}
          value={counts ? counts.overdue : '—'}
          loading={!counts && !summary.isError}
          onClick={() => pickCard('overdue')}
          className={cardState === 'overdue' ? ACTIVE_CARD : ''}
        />
      </div>

      <FilterBar
        search={{ value: searchText, onChange: setSearchText, placeholder: t('requests:filters.searchPlaceholder') }}
        chips={chips}
        onClearAll={clearAll}
        resultCount={!loading && !list.error ? t('requests:filters.results', { count: list.total }) : undefined}
      >
        <div className="w-60">
          <Combobox
            aria-label={t('requests:practice.filters.client')}
            options={clientOptions}
            value={clientId}
            clearable
            loading={facet.isLoading}
            placeholder={t('requests:practice.filters.clientPlaceholder')}
            emptyText={t('requests:practice.filters.clientEmpty')}
            onValueChange={(next) => patch((p) => (next ? p.set('client', next) : p.delete('client')))}
          />
        </div>
        <div className="w-52">
          <Select
            aria-label={t('requests:practice.filters.waitingLabel')}
            options={waitingOptions}
            value={overdue ? 'all' : waitingOn}
            onValueChange={(value) =>
              patch((p) => {
                p.set('waitingOn', value);
                p.delete('overdue');
              })
            }
          />
        </div>
        <KindFilter value={kinds} onChange={(next) => patch((p) => (next.length > 0 ? p.set('kind', next.join(',')) : p.delete('kind')))} />
        <Checkbox checked={overdue} onChange={(e) => patch((p) => (e.target.checked ? p.set('overdue', '1') : p.delete('overdue')))} label={t('requests:filters.overdue')} />
      </FilterBar>
      {facet.data?.truncated ? <p className="text-xs text-text-muted">{t('requests:practice.filters.truncated')}</p> : null}

      {list.error ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('requests:what')} />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-lg border border-border bg-surface shadow-card">
            <DataTable
              tableId="practice.requests.list"
              density="compact"
              columns={columns}
              data={list.rows}
              loading={loading}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.id}
              onRowClick={open}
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
