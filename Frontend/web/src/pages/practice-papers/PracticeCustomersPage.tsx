import { CUSTOMER_SIZES, PORTAL_BULK_MAX, PORTAL_UPLOAD_KINDS, PRACTICE_CUSTOMER_FILTERS, PRACTICE_CUSTOMER_SORTS } from '@books/shared';
import type { CustomerSize, PracticeCustomerFilter, PracticeCustomerView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FileClock, Inbox, KeyRound, UserX, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SyntheticEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import { PRACTICE_PAPERS_PATH, PaperKindIcon, isPeriod, recentPeriods, useInvalidatePapers, usePortalCustomers, usualPeriod } from '../../entities/customer-paper/index.js';
import { BulkCustomerLoginsDialog, CustomerLoginsDialog } from '../../features/customer-logins/index.js';
import { setCustomerSize } from '../../shared/api/customerPortal.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime, formatMonth } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, DataTable, EmptyState, FilterBar, Pagination, Select, StatCard, StatusChip, Tooltip, toast } from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';

const ALL = 'all';
const TILES: { show: PracticeCustomerFilter | null; count: 'customers' | 'withNewPapers' | 'nothingSent' | 'noLogin'; icon: typeof Users; tone: StatCardTone }[] = [
  { show: null, count: 'customers', icon: Users, tone: 'primary' },
  { show: 'new_papers', count: 'withNewPapers', icon: Inbox, tone: 'info' },
  { show: 'nothing_sent', count: 'nothingSent', icon: FileClock, tone: 'warning' },
  { show: 'no_login', count: 'noLogin', icon: UserX, tone: 'danger' },
];
/** A button inside a row must not also open the row. */
const stop = { onClick: (e: SyntheticEvent) => e.stopPropagation(), onKeyDown: (e: SyntheticEvent) => e.stopPropagation() };

/** `/practice/papers/customers`: who has sent what for a month, who has nothing in yet, who cannot sign in, and how big each customer is. */
export function PracticeCustomersPage() {
  const firmId = useOutletContext<string>();
  const { t, i18n } = useAppTranslation(['portal', 'common']);
  const canEdit = usePermission('portal.edit');
  const canShare = usePermission('portal.share');
  const { switchToCompany } = useActingContext();
  const invalidate = useInvalidatePapers();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show', 'size', 'month', 'order'], defaultPageSize: 25 });
  const period = isPeriod(params.filters['month']) ? params.filters['month'] : usualPeriod();
  const show = PRACTICE_CUSTOMER_FILTERS.find((f) => f === params.filters['show']);
  const size = params.filters['size'] === 'unset' ? ('unset' as const) : CUSTOMER_SIZES.find((s) => s === params.filters['size']);
  const sort = PRACTICE_CUSTOMER_SORTS.find((s) => s === params.filters['order']) ?? 'name';
  const query = usePortalCustomers(firmId, {
    period,
    page: params.page,
    pageSize: Math.min(params.pageSize, 100),
    sort,
    ...(show ? { show } : {}),
    ...(size ? { size } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  // Kept by customer, so ticking goes on across pages and searches.
  const [picked, setPicked] = useState<ReadonlyMap<string, PracticeCustomerView>>(new Map());
  const [loginsOf, setLoginsOf] = useState<PracticeCustomerView | null>(null);
  const [bulk, setBulk] = useState(false);
  const resize = useMutation({ mutationFn: (input: { ids: string[]; size: CustomerSize | null }) => setCustomerSize(firmId, { companyIds: input.ids, size: input.size }) });

  const data = query.data;
  const rows = useMemo(() => data?.data ?? [], [data]);
  const month = formatMonth(period, i18n.language);

  async function open(row: PracticeCustomerView, path?: string) {
    try {
      await switchToCompany(row.id, path);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }
  async function changeSize(ids: string[], next: string) {
    try {
      const { updated } = await resize.mutateAsync({ ids, size: CUSTOMER_SIZES.find((s) => s === next) ?? null });
      toast({ tone: 'success', title: t('portal:size.saved', { count: updated }) });
      setPicked(new Map());
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
    void invalidate();
  }
  const setSelected = (ids: Set<string>) =>
    setPicked((current) => {
      const next = new Map(current);
      for (const row of rows) {
        if (ids.has(row.id)) next.set(row.id, row);
        else next.delete(row.id);
      }
      return next;
    });

  const sizeOptions = [{ value: 'none', label: t('portal:size.unset') }, ...CUSTOMER_SIZES.map((value) => ({ value: value as string, label: t(`portal:size.${value}`) }))];

  const columns: ColumnDef<PracticeCustomerView, unknown>[] = [
    {
      id: 'customer',
      header: t('portal:column.customer'),
      meta: { kind: 'text', label: t('portal:column.customer'), mobile: 'title' },
      cell: ({ row: { original: c } }) => (
        <div className="min-w-0 max-w-[18rem]">
          <div className="truncate font-medium text-text" title={c.name}>
            {c.name}
          </div>
          {c.gstin ? <div className="truncate text-xs tabular-nums text-text-muted">{c.gstin}</div> : null}
        </div>
      ),
    },
    {
      id: 'size',
      header: t('portal:column.size'),
      meta: { kind: 'text', label: t('portal:column.size'), mobile: 'detail' },
      cell: ({ row: { original: c } }) =>
        canEdit ? (
          <div className="w-32" {...stop}>
            <Select aria-label={t('portal:size.of', { name: c.name })} value={c.size ?? 'none'} disabled={resize.isPending} onValueChange={(next) => void changeSize([c.id], next)} options={sizeOptions} />
          </div>
        ) : (
          t(`portal:size.${c.size ?? 'unset'}`)
        ),
    },
    {
      id: 'new',
      header: t('portal:column.newPapers'),
      meta: { kind: 'number', label: t('portal:column.newPapers'), mobile: 'detail' },
      cell: ({ row: { original: c } }) =>
        c.newPapers > 0 ? (
          <Link
            to={`${PRACTICE_PAPERS_PATH}?customer=${c.id}`}
            aria-label={t('portal:customers.openPapers', { count: c.newPapers, name: c.name })}
            className="inline-flex min-w-8 justify-center rounded-full bg-info-subtle px-2 py-0.5 font-semibold text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            {...stop}
          >
            {c.newPapers}
          </Link>
        ) : (
          <span className="text-text-subtle">0</span>
        ),
    },
    {
      id: 'sent',
      header: t('portal:customers.sentFor', { month }),
      meta: { kind: 'status', label: t('portal:customers.sentFor', { month }), mobile: 'detail' },
      cell: ({ row: { original: c } }) => (
        <span className="flex items-center gap-1">
          {PORTAL_UPLOAD_KINDS.map((kind) => {
            const text = t('portal:customers.kindCount', { kind: t(`portal:kind.${kind}`), count: c.sent[kind] });
            return (
              <Tooltip key={kind} content={text}>
                <span
                  className={`inline-flex h-7 min-w-9 items-center justify-center gap-1 rounded-md px-1.5 text-xs font-medium tabular-nums ${c.sent[kind] > 0 ? 'bg-success-subtle text-success' : 'bg-surface-muted text-text-subtle'}`}
                >
                  <PaperKindIcon kind={kind} className="h-3.5 w-3.5" />
                  <span aria-hidden="true">{c.sent[kind] > 0 ? c.sent[kind] : ''}</span>
                  <span className="sr-only">{text}</span>
                </span>
              </Tooltip>
            );
          })}
        </span>
      ),
    },
    {
      id: 'lastPaper',
      header: t('portal:column.lastPaper'),
      meta: { kind: 'date', label: t('portal:column.lastPaper'), mobile: 'detail' },
      cell: ({ row: { original: c } }) => (c.lastPaperAt ? <span title={formatDateTime(c.lastPaperAt)}>{formatDate(c.lastPaperAt)}</span> : <span className="text-text-subtle">—</span>),
    },
    {
      id: 'login',
      header: t('portal:column.login'),
      meta: { kind: 'status', label: t('portal:column.login'), mobile: 'detail' },
      cell: ({ row: { original: c } }) =>
        c.logins === 0 ? (
          <StatusChip tone="neutral">{t('portal:customers.noLogin')}</StatusChip>
        ) : c.lastSignInAt ? (
          <StatusChip tone="success">{t('portal:customers.signedIn', { date: formatDate(c.lastSignInAt) })}</StatusChip>
        ) : (
          <StatusChip tone="warning">{t('portal:customers.notSignedIn')}</StatusChip>
        ),
    },
  ];

  const narrowed = params.search !== '' || show !== undefined || size !== undefined;
  const chosen = [...picked.values()];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {TILES.map((tile) => (
          <StatCard
            key={tile.count}
            tone={tile.tone}
            icon={tile.icon}
            label={t(`portal:customers.tile.${tile.count}`)}
            description={t(`portal:customers.tileHint.${tile.count}`, { month })}
            value={data?.totals[tile.count] ?? '—'}
            loading={query.isPending}
            onClick={() => params.setFilter('show', tile.show === show ? null : tile.show)}
            className={tile.show !== null && tile.show === show ? 'ring-2 ring-primary' : ''}
          />
        ))}
      </div>

      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('portal:customers.search') }}
        chips={[
          ...(show ? [{ key: 'show', label: t(`portal:customers.show.${show}`), onRemove: () => params.setFilter('show', null) }] : []),
          ...(size ? [{ key: 'size', label: t(`portal:size.${size}`), onRemove: () => params.setFilter('size', null) }] : []),
        ]}
        onClearAll={params.clearFilters}
        resultCount={data ? t('portal:customers.count', { count: data.total }) : undefined}
        quick={
          <div className="w-44">
            <Select aria-label={t('portal:filter.month')} value={period} onValueChange={(value) => params.setFilter('month', value)} options={recentPeriods().map((value) => ({ value, label: formatMonth(value, i18n.language) }))} />
          </div>
        }
      >
        <div className="w-full md:w-52">
          <Select
            aria-label={t('portal:customers.showLabel')}
            value={show ?? ALL}
            onValueChange={(value) => params.setFilter('show', value === ALL ? null : value)}
            options={[{ value: ALL, label: t('portal:customers.show.all') }, ...PRACTICE_CUSTOMER_FILTERS.map((value) => ({ value, label: t(`portal:customers.show.${value}`) }))]}
          />
        </div>
        <div className="w-full md:w-40">
          <Select
            aria-label={t('portal:column.size')}
            value={size ?? ALL}
            onValueChange={(value) => params.setFilter('size', value === ALL ? null : value)}
            options={[{ value: ALL, label: t('portal:size.all') }, ...[...CUSTOMER_SIZES, 'unset' as const].map((value) => ({ value, label: t(`portal:size.${value}`) }))]}
          />
        </div>
        <div className="w-full md:w-48">
          <Select
            aria-label={t('portal:customers.orderLabel')}
            value={sort}
            onValueChange={(value) => params.setFilter('order', value === 'name' ? null : value)}
            options={PRACTICE_CUSTOMER_SORTS.map((value) => ({ value, label: t(`portal:customers.order.${value}`) }))}
          />
        </div>
      </FilterBar>

      {query.isError && !data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('portal:customers.what')} />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          loading={query.isPending}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(c) => c.id}
          onRowClick={(c) => void open(c, '/papers')}
          maxHeight="none"
          {...(canEdit || canShare ? { selection: { selectedIds: new Set(picked.keys()), onSelectedIdsChange: setSelected, getRowLabel: (c: PracticeCustomerView) => t('portal:select.row', { name: c.name }) } } : {})}
          rowActions={(c) => (
            <Button type="button" variant="outline" size="sm" onClick={() => setLoginsOf(c)} aria-label={t('portal:logins.openFor', { name: c.name })}>
              <KeyRound aria-hidden="true" className="h-4 w-4" />
              {t('portal:logins.open')}
            </Button>
          )}
          emptyState={
            narrowed ? (
              <EmptyState
                variant="search"
                title={t('portal:customers.emptyFiltered')}
                action={
                  <Button type="button" variant="outline" onClick={params.clearFilters}>
                    {t('common:actions.clearFilters')}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Users}
                title={t('portal:customers.empty')}
                description={t('portal:customers.emptyHint')}
                action={
                  <Button asChild>
                    <Link to="/practice/clients">{t('portal:customers.emptyAction')}</Link>
                  </Button>
                }
              />
            )
          }
        />
      )}
      {data && data.total > 0 ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} totalPages={data.totalPages} onPageChange={params.setPage} onPageSizeChange={params.setPageSize} />
      ) : null}

      {chosen.length > 0 ? (
        <div role="status" className="sticky bottom-4 z-20 mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-elevated px-4 py-3 shadow-lg">
          <span className="text-sm font-medium text-text">{t('portal:customers.selected', { count: chosen.length })}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(new Map())}>
              <X aria-hidden="true" className="h-4 w-4" />
              {t('portal:select.clear')}
            </Button>
            {canEdit ? (
              <div className="w-40">
                <Select aria-label={t('portal:size.set')} placeholder={t('portal:size.set')} value="" disabled={resize.isPending || chosen.length > 200} onValueChange={(next) => void changeSize(chosen.map((c) => c.id), next)} options={sizeOptions} />
              </div>
            ) : null}
            {canShare ? (
              <Button type="button" size="sm" disabled={chosen.length > PORTAL_BULK_MAX} onClick={() => setBulk(true)}>
                <KeyRound aria-hidden="true" className="h-4 w-4" />
                {chosen.length > PORTAL_BULK_MAX ? t('portal:logins.bulkMax', { max: PORTAL_BULK_MAX }) : t('portal:logins.bulkOpen')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <CustomerLoginsDialog firmId={firmId} customer={loginsOf} onClose={() => setLoginsOf(null)} />
      <BulkCustomerLoginsDialog
        firmId={firmId}
        customers={bulk ? chosen : null}
        onClose={() => {
          setBulk(false);
          setPicked(new Map());
        }}
      />
    </>
  );
}
