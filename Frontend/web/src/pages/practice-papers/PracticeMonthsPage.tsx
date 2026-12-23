import { PRACTICE_MONTH_STATES } from '@books/shared';
import type { PracticeMonthView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { BellRing, CalendarCheck2, CheckCircle2, CircleSlash, Clock, Settings2, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';

import { MonthItemChip, MonthStateChip, PRACTICE_MONTHS_PATH, PaperKindIcon, isPeriod, recentPeriods, useFirmMonthList, useFirmMonths, useInvalidatePapers, usualPeriod } from '../../entities/customer-paper/index.js';
import { FirmMonthListDialog } from '../../features/month-list/index.js';
import { remindCustomers } from '../../shared/api/customerPortal.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatMonth } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, DataTable, EmptyState, Select, StatCard, toast } from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';

const TILES: { state: PracticeMonthView['state']; icon: typeof Clock; tone: StatCardTone }[] = [
  { state: 'late', icon: TriangleAlert, tone: 'danger' },
  { state: 'open', icon: Clock, tone: 'info' },
  { state: 'complete', icon: CheckCircle2, tone: 'success' },
  { state: 'off', icon: CircleSlash, tone: 'primary' },
];
/** The server takes this many at once. */
const REMIND_MAX = 200;
const canRemind = (r: PracticeMonthView): boolean => r.state === 'open' || r.state === 'late';

/** `/practice/papers/months`: for one month, which customers sent everything, who is late, and a reminder to those. */
export function PracticeMonthsPage() {
  const firmId = useOutletContext<string>();
  const { t, i18n } = useAppTranslation(['portal', 'common']);
  const navigate = useNavigate();
  const mayRemind = usePermission('portal.approve');
  const invalidate = useInvalidatePapers();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['state', 'month'], defaultPageSize: 25 });
  const period = isPeriod(params.filters['month']) ? params.filters['month'] : usualPeriod();
  const state = PRACTICE_MONTH_STATES.find((s) => s === params.filters['state']);
  const list = useFirmMonthList(firmId);
  const query = useFirmMonths(firmId, { period, page: params.page, pageSize: Math.min(params.pageSize, 100), ...(state ? { state } : {}), ...(params.search ? { search: params.search } : {}) });
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const remind = useMutation({ mutationFn: (companyIds: string[]) => remindCustomers(firmId, { period, companyIds }) });
  const data = query.data;
  const rows = data?.data ?? [];
  const month = formatMonth(period, i18n.language);

  async function sendReminder(ids: string[]) {
    try {
      const { reminded } = await remind.mutateAsync(ids);
      toast({ tone: 'success', title: t('portal:months.remind.done', { count: reminded }) });
      setPicked(new Set());
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
    void invalidate();
  }
  function changeMonth(value: string) {
    setPicked(new Set()); // Who is late in one month says nothing about another.
    params.setFilter('month', value);
  }

  const settingsButton = list.data?.canChange ? (
    <Button type="button" variant={list.data.enabled ? 'outline' : 'primary'} onClick={() => setSettings(true)}>
      <Settings2 aria-hidden="true" className="h-4 w-4" />
      {t(list.data.enabled ? 'portal:monthList.open' : 'portal:monthList.turnOn')}
    </Button>
  ) : null;

  const columns: ColumnDef<PracticeMonthView, unknown>[] = [
    {
      id: 'customer',
      header: t('portal:column.customer'),
      meta: { kind: 'text', label: t('portal:column.customer'), mobile: 'title' },
      cell: ({ row: { original: r } }) => <span className="font-medium text-text">{r.company.name}</span>,
    },
    { id: 'state', header: t('portal:column.status'), meta: { kind: 'status', label: t('portal:column.status'), mobile: 'detail' }, cell: ({ row: { original: r } }) => <MonthStateChip state={r.state} /> },
    {
      id: 'items',
      header: t('portal:months.column.papers'),
      meta: { kind: 'text', label: t('portal:months.column.papers'), mobile: 'detail' },
      cell: ({ row: { original: r } }) =>
        r.items.length === 0 ? (
          <span className="text-text-subtle">—</span>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {r.items.map((item) => (
              <li key={item.kind} className="flex items-center gap-1.5 whitespace-nowrap text-sm">
                <PaperKindIcon kind={item.kind} />
                <span className="text-text">{t(`portal:kind.${item.kind}`)}</span>
                <MonthItemChip item={item} />
              </li>
            ))}
          </ul>
        ),
    },
    { id: 'due', header: t('portal:months.column.due'), meta: { kind: 'date', label: t('portal:months.column.due'), mobile: 'detail' }, cell: ({ row: { original: r } }) => (r.dueOn ? formatDate(r.dueOn) : <span className="text-text-subtle">—</span>) },
  ];

  const nothingAsked = data !== undefined && list.data?.enabled === false && data.totals.off === data.totals.open + data.totals.late + data.totals.complete + data.totals.off;
  const narrowed = params.search !== '' || state !== undefined;

  return (
    <>
      {nothingAsked && !narrowed ? (
        <EmptyState icon={CalendarCheck2} title={t('portal:months.start.title')} description={t('portal:months.start.description')} action={settingsButton} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {TILES.map((tile) => (
              <StatCard
                key={tile.state}
                tone={tile.tone}
                icon={tile.icon}
                label={t(`portal:months.tile.${tile.state}`)}
                description={month}
                value={data?.totals[tile.state] ?? '—'}
                loading={query.isPending}
                onClick={() => params.setFilter('state', tile.state === state ? null : tile.state)}
                className={tile.state === state ? 'ring-2 ring-primary' : ''}
              />
            ))}
          </div>
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isPending}
            error={query.isError && !data ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('portal:customers.what')} /> : undefined}
            search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('portal:customers.search') }}
            filters={{
              fields: [{ type: 'select', name: 'state', label: t('portal:column.status'), placeholder: t('portal:filter.all'), options: PRACTICE_MONTH_STATES.map((value) => ({ value, label: t(`portal:months.state.${value}`) })) }],
              values: { state },
              onApply: params.setFilters,
            }}
            toolbarStart={
              <>
                <div className="w-44">
                  <Select aria-label={t('portal:filter.month')} value={period} onValueChange={changeMonth} options={recentPeriods().map((value) => ({ value, label: formatMonth(value, i18n.language) }))} />
                </div>
                {settingsButton}
              </>
            }
            resultCount={data ? t('portal:customers.count', { count: data.total }) : undefined}
            pagination={{
              enabled: data !== undefined && data.total > 0,
              page: data?.page ?? 1,
              pageSize: data?.pageSize ?? params.pageSize,
              total: data?.total ?? 0,
              totalPages: data?.totalPages ?? 1,
              onPageChange: params.setPage,
              onPageSizeChange: params.setPageSize,
            }}
            getRowId={(r) => r.company.id}
            onRowClick={(r) => void navigate(`${PRACTICE_MONTHS_PATH}/${r.company.id}`)}
            maxHeight="none"
            {...(mayRemind ? { selection: { selectedIds: picked, onSelectedIdsChange: setPicked, getRowLabel: (r: PracticeMonthView) => t('portal:select.row', { name: r.company.name }) } } : {})}
            {...(mayRemind
              ? {
                  rowActions: (r: PracticeMonthView) =>
                    canRemind(r) ? (
                      <Button type="button" size="sm" variant="outline" disabled={remind.isPending} aria-label={t('portal:months.remind.one', { name: r.company.name })} onClick={() => void sendReminder([r.company.id])}>
                        <BellRing aria-hidden="true" className="h-4 w-4" />
                        {t('portal:months.remind.open')}
                      </Button>
                    ) : null,
                }
              : {})}
            emptyState={
              <EmptyState
                variant="search"
                title={t('portal:customers.emptyFiltered')}
                action={
                  <Button type="button" variant="outline" onClick={params.clearFilters}>
                    {t('common:actions.clearFilters')}
                  </Button>
                }
              />
            }
          />
          <p className="text-sm text-text-muted">{t('portal:months.remind.automatic')}</p>
        </>
      )}
      {picked.size > 0 ? (
        <div role="status" className="sticky bottom-4 z-20 mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-elevated px-4 py-3 shadow-lg">
          <span className="text-sm font-medium text-text">{t('portal:customers.selected', { count: picked.size })}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
              <X aria-hidden="true" className="h-4 w-4" />
              {t('portal:select.clear')}
            </Button>
            <Button type="button" size="sm" loading={remind.isPending} disabled={picked.size > REMIND_MAX} onClick={() => void sendReminder([...picked])}>
              <BellRing aria-hidden="true" className="h-4 w-4" />
              {t('portal:months.remind.many')}
            </Button>
          </div>
        </div>
      ) : null}
      <FirmMonthListDialog firmId={firmId} open={settings} onClose={() => setSettings(false)} />
    </>
  );
}
