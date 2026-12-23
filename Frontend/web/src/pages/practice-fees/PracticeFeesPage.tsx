import { FIRM_FEE_STATES, addMonths } from '@books/shared';
import type { BillFirmFeesResponse, FirmFeeRow, FirmFeeState } from '@books/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Briefcase, CalendarOff, CheckCheck, CircleSlash, HandCoins, Hourglass, Settings2, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { BillDialog } from './BillDialog.js';
import { BillingSettingsDrawer } from './BillingSettingsDrawer.js';
import { FeeDrawer } from './FeeDrawer.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { INVOICES_PATH, invoicePath } from '../../entities/sales-document/index.js';
import { firmFeeKeys, listFirmFees, removeFirmFee } from '../../shared/api/firm-fees.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { htmlLang, translateApiError, useFirmFeesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatMonth, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  Alert,
  ApiErrorState,
  Button,
  ConfirmDialog,
  DataTable,
  DropdownMenuItem,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Pagination,
  RowActionsMenu,
  Select,
  StatCard,
  StatusChip,
  cn,
  toast,
} from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';

const TILES: { state: FirmFeeState; icon: LucideIcon; tone: StatCardTone }[] = [
  { state: 'to_bill', icon: Hourglass, tone: 'warning' },
  { state: 'billed', icon: CheckCheck, tone: 'success' },
  { state: 'not_due', icon: CalendarOff, tone: 'info' },
  { state: 'no_fee', icon: CircleSlash, tone: 'danger' },
];
const STATE_TONE = { to_bill: 'warning', billed: 'success', not_due: 'info', no_fee: 'neutral' } as const;
const NOT_BILLED = ['state_missing', 'customer_inactive'] as const;
/** The month in progress and the twelve before it, as far back as the server points out missed months. */
const MONTHS_OFFERED = 13;

/**
 * `/practice/fees?month=` (T-5802): what each client pays the firm, and one button that bills everyone for a month. The
 * invoices are made in the books of the firm's own company; nothing is sent to a client from here.
 */
export function PracticeFeesPage() {
  const { t, i18n } = useFirmFeesTranslation();
  const firmId = useFirmId();
  const queryClient = useQueryClient();
  const { switchToCompany } = useActingContext();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['state', 'month'], defaultPageSize: 50 });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<FirmFeeRow[] | null>(null);
  const [removing, setRemoving] = useState<FirmFeeRow | null>(null);
  const [panel, setPanel] = useState<'settings' | 'bill' | null>(null);
  const [result, setResult] = useState<BillFirmFeesResponse | null>(null);

  const now = todayIso().slice(0, 7);
  const asked = params.filters.month ?? '';
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) && asked <= now ? asked : now;
  const offered = Array.from({ length: MONTHS_OFFERED }, (_, i) => addMonths(now, -i));
  const months = offered.includes(month) ? offered : [...offered, month];
  const monthName = (m: string) => formatMonth(m, htmlLang(i18n.language));
  const state = FIRM_FEE_STATES.find((s) => s === params.filters.state) ?? null;
  const listQuery = { month, page: params.page, pageSize: Math.min(params.pageSize, 200), ...(state ? { state } : {}), ...(params.search ? { search: params.search } : {}) };
  const query = useQuery({
    queryKey: firmFeeKeys.list(firmId ?? '', listQuery),
    queryFn: ({ signal }) => listFirmFees(firmId ?? '', listQuery, signal),
    enabled: firmId !== null,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (row: FirmFeeRow) => removeFirmFee(firmId ?? '', row.company.id, row.fee?.version ?? 0),
    onSuccess: () => toast({ tone: 'success', title: t('firmFees:remove.done') }),
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
    onSettled: () => {
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: firmFeeKeys.firm(firmId ?? '') });
    },
  });

  const data = query.data;
  const rows = useMemo(() => data?.data ?? [], [data]);
  const own = data?.settings ?? null;
  const openOwn = (landing: string) => {
    if (own) switchToCompany(own.company.id, landing).catch((error: unknown) => toast({ tone: 'danger', title: translateApiError(error) }));
  };

  const columns = useMemo<ColumnDef<FirmFeeRow, unknown>[]>(
    () => [
      { id: 'client', header: t('firmFees:column.client'), meta: { mobile: 'title' }, cell: ({ row }) => <span className="font-medium text-text">{row.original.company.name}</span> },
      {
        id: 'fee',
        header: t('firmFees:column.fee'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row: { original: r } }) =>
          r.fee ? (
            <span className="flex flex-col items-end">
              <span className="tabular-nums">{formatMoney(r.fee.amount)}</span>
              <span className="text-xs text-text-muted">{t(`firmFees:frequency.${r.fee.frequency}`)}</span>
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'period',
        header: t('firmFees:column.period'),
        meta: { mobile: 'detail' },
        cell: ({ row: { original: r } }) => (r.period ? `${formatDate(r.period.from)} – ${formatDate(r.period.to)}` : '—'),
      },
      { id: 'state', header: t('firmFees:column.state'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <StatusChip tone={STATE_TONE[row.original.state]}>{t(`firmFees:state.${row.original.state}`)}</StatusChip> },
      {
        id: 'invoice',
        header: t('firmFees:column.invoice'),
        meta: { mobile: 'detail' },
        cell: ({ row: { original: r } }) =>
          r.invoice ? (
            <span className="flex flex-col">
              <span>{r.invoice.number ?? t('firmFees:draft')}</span>
              <span className="text-xs tabular-nums text-text-muted">{t('firmFees:withGst', { amount: formatMoney(r.invoice.total) })}</span>
            </span>
          ) : (
            '—'
          ),
      },
    ],
    [t],
  );

  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('firmFees:noFirm.title')} description={t('firmFees:noFirm.body')} />
      </div>
    );
  }

  const change = (act: () => void) => {
    setSelected(new Set());
    act();
  };
  const setState = (next: FirmFeeState | null) => change(() => params.setFilter('state', next));
  const setMonth = (next: string) =>
    change(() => {
      setResult(null);
      params.setFilter('month', next === now ? null : next);
    });
  const canEdit = data?.can.edit === true;
  const waiting = data?.toBillIds.length ?? 0;
  const ready = own?.usable === true;
  const filtering = state !== null || params.search !== '';
  const chosen = rows.filter((r) => selected.has(r.company.id));
  const countOf = { to_bill: data?.summary.toBill.count, billed: data?.summary.billed.count, not_due: data?.summary.notDue, no_fee: data?.summary.noFee };
  const amountOf = { to_bill: data?.summary.toBill.amount, billed: data?.summary.billed.amount, not_due: undefined, no_fee: undefined };

  return (
    <PageContainer width="wide">
      <PageHeader
        title={t('firmFees:title')}
        description={t('firmFees:description')}
        icon={HandCoins}
        {...(canEdit
          ? {
              actions: (
                <>
                  <Button type="button" variant="outline" onClick={() => setPanel('settings')}>
                    <Settings2 aria-hidden className="size-4" />
                    {t('firmFees:settings.open')}
                  </Button>
                  <Button type="button" disabled={!ready || waiting === 0} onClick={() => change(() => setPanel('bill'))}>
                    {waiting === 0 ? t('firmFees:bill.none') : t('firmFees:bill.open', { count: waiting })}
                  </Button>
                </>
              ),
            }
          : {})}
      />

      {query.isError && !data ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('firmFees:title')} />
      ) : (
        <>
          {data && !ready ? <Alert tone={own ? 'warning' : 'info'} title={t(own ? 'firmFees:setup.broken' : 'firmFees:setup.title')} description={t('firmFees:setup.body')} /> : null}
          {result ? (
            <Alert
              tone={result.notBilled.length > 0 || result.leftAsDraft.length > 0 ? 'warning' : 'success'}
              title={t('firmFees:result.made', { count: result.created })}
              description={
                <span className="flex flex-col items-start gap-1">
                  {result.posted > 0 ? <span>{t('firmFees:result.posted', { count: result.posted })}</span> : null}
                  {result.leftAsDraft.length > 0 ? <span>{t('firmFees:result.leftAsDraft', { names: result.leftAsDraft.join(', ') })}</span> : null}
                  {NOT_BILLED.map((reason) => {
                    const names = result.notBilled.filter((n) => n.reason === reason).map((n) => n.client);
                    return names.length > 0 ? <span key={reason}>{t(`firmFees:result.${reason}`, { names: names.join(', ') })}</span> : null;
                  })}
                  {result.created > 0 && own ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => openOwn(INVOICES_PATH)}>
                      {t('firmFees:result.open', { company: own.company.name })}
                    </Button>
                  ) : null}
                </span>
              }
            />
          ) : null}
          {data?.missed && data.missed.month !== month ? (
            <Alert
              tone="warning"
              title={t('firmFees:missed.title', { count: data.missed.count, month: monthName(data.missed.month) })}
              description={
                <Button type="button" variant="outline" size="sm" onClick={() => setMonth(data.missed!.month)}>
                  {t('firmFees:missed.open', { month: monthName(data.missed.month) })}
                </Button>
              }
            />
          ) : null}

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {TILES.map(({ state: key, icon, tone }) => {
              const active = state === key;
              const amount = amountOf[key];
              return (
                <StatCard
                  key={key}
                  label={t(`firmFees:state.${key}`)}
                  icon={icon}
                  tone={tone}
                  value={countOf[key] ?? '—'}
                  loading={!data}
                  {...(amount !== undefined ? { description: t(key === 'billed' ? 'firmFees:withGst' : 'firmFees:beforeGst', { amount: formatMoney(amount) }) } : {})}
                  onClick={() => setState(active ? null : key)}
                  className={active ? 'ring-2 ring-primary' : ''}
                />
              );
            })}
          </div>

          <FilterBar
            search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('firmFees:search') }}
            chips={state ? [{ key: 'state', label: t(`firmFees:state.${state}`), onRemove: () => setState(null) }] : []}
            onClearAll={() => change(params.clearFilters)}
            resultCount={data ? t('firmFees:results', { count: data.total }) : undefined}
          >
            <div className="w-full md:w-48">
              <Select aria-label={t('firmFees:month')} value={month} options={months.map((m) => ({ value: m, label: monthName(m) }))} onValueChange={setMonth} />
            </div>
          </FilterBar>

          {chosen.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-muted p-3" role="region" aria-label={t('firmFees:selection.label')}>
              <p role="status" className="text-sm font-medium text-text">
                {t('firmFees:selection.count', { count: chosen.length })}
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(chosen)}>
                {t('firmFees:selection.set')}
              </Button>
            </div>
          ) : null}

          <div className={cn('transition-opacity duration-fast ease-standard', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isPlaceholderData}>
            <DataTable
              tableId="practice.fees"
              columnChooser
              density="compact"
              columns={columns}
              data={rows}
              loading={query.isPending}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.company.id}
              {...(canEdit
                ? {
                    onRowClick: (row: FirmFeeRow) => setEditing([row]),
                    selection: { selectedIds: selected, onSelectedIdsChange: setSelected, getRowLabel: (row: FirmFeeRow) => t('firmFees:selection.row', { name: row.company.name }), selectAllLabel: t('firmFees:selection.all') },
                  }
                : {})}
              rowActions={(row) => {
                const { invoice } = row;
                const items = [
                  canEdit ? (
                    <DropdownMenuItem key="edit" onSelect={() => setEditing([row])}>
                      {t(row.fee ? 'firmFees:action.change' : 'firmFees:action.set')}
                    </DropdownMenuItem>
                  ) : null,
                  invoice?.id ? (
                    <DropdownMenuItem key="open" onSelect={() => openOwn(invoicePath(invoice.id!))}>
                      {t('firmFees:action.open')}
                    </DropdownMenuItem>
                  ) : null,
                  canEdit && row.fee ? (
                    <DropdownMenuItem key="remove" onSelect={() => setRemoving(row)}>
                      {t('firmFees:action.remove')}
                    </DropdownMenuItem>
                  ) : null,
                ].filter(Boolean);
                return items.length > 0 ? <RowActionsMenu label={t('firmFees:action.menu', { name: row.company.name })}>{items}</RowActionsMenu> : null;
              }}
              emptyState={
                filtering ? (
                  <EmptyState
                    variant="search"
                    title={t('firmFees:empty.filtered')}
                    action={
                      <Button type="button" variant="outline" onClick={params.clearFilters}>
                        {t('common:actions.clearFilters')}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState icon={Users} title={t('firmFees:empty.title')} description={t('firmFees:empty.body')} />
                )
              }
            />
          </div>
          {rows.length > 0 && data ? (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              totalPages={data.totalPages}
              onPageChange={(page) => change(() => params.setPage(page))}
              onPageSizeChange={(size) => change(() => params.setPageSize(size))}
            />
          ) : null}
        </>
      )}

      {editing ? (
        <FeeDrawer
          firmId={firmId}
          rows={editing}
          month={month}
          onClose={() => {
            setEditing(null);
            setSelected(new Set());
          }}
        />
      ) : null}
      {panel === 'settings' ? <BillingSettingsDrawer firmId={firmId} settings={own} onClose={() => setPanel(null)} /> : null}
      {panel === 'bill' && data && own ? (
        <BillDialog
          firmId={firmId}
          board={data}
          monthLabel={monthName(month)}
          onClose={() => setPanel(null)}
          onDone={(done) => {
            setPanel(null);
            setResult(done);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('firmFees:remove.title', { name: removing?.company.name ?? '' })}
        description={t('firmFees:remove.body')}
        confirmLabel={t('firmFees:action.remove')}
        tone="danger"
        pending={remove.isPending}
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />
    </PageContainer>
  );
}
