import { AGEING_BUCKETS, BILL_BUCKET_KEYS, BILL_OUTSTANDING_SORTS, PARTY_OUTSTANDING_SORTS } from '@books/shared';
import type { BillBucket, OutstandingBillRow, OutstandingPartyRow, OutstandingSide, ReportKey, ReportWarning } from '@books/shared';
import { AlertTriangle, Clock, ReceiptText, Wallet, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { OutstandingGate } from './OutstandingLayout.js';
import { PartyRowActions, PartyTrackingMeta, SignedMoney, SortHeader, overdueTone, useBillColumns } from './outstandingParts.js';
import { usePartyName, useRegisterUrl } from './registerHooks.js';
import { useOutstandingBills, useOutstandingParties } from '../../entities/report/index.js';
import { ReminderTemplateDialog } from '../../features/edit-reminder-template/index.js';
import { ReportFilterBar, ReportPeriodMeta } from '../../features/pick-report-range/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney, sumMoney } from '../../shared/lib/money.js';
import {
  Button,
  Checkbox,
  EmptyState,
  Input,
  Label,
  SearchInput,
  SegmentedControl,
  Skeleton,
  StatCard,
  cn,
} from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';
import { RegisterTable, layoutRows } from '../../widgets/register-table/index.js';
import type { RegisterColumn } from '../../widgets/register-table/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const TILE_CLASS = 'flex min-w-0 flex-col gap-0.5 rounded-lg border bg-surface p-3 text-left';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY_INPUT = /^\d{1,16}(\.\d{1,2})?$/;
const VIEWS = ['party', 'bill'] as const;
const BASES = ['due_date', 'doc_date'] as const;
const BUCKET_COLUMN_KEYS = AGEING_BUCKETS.map((b) => b.key);

type View = (typeof VIEWS)[number];
type Basis = (typeof BASES)[number];

/** A party row with its four buckets lifted to top-level keys, so the server's totals row (same keys) formats like any row. */
type PartyFlat = OutstandingPartyRow & Record<(typeof BUCKET_COLUMN_KEYS)[number], string>;

const flatten = (row: OutstandingPartyRow): PartyFlat => ({ ...row, ...row.buckets });

/**
 * Everything the page keeps in the URL (T-1725 D2), validated: a future or malformed date, an unknown view, basis or sort and a
 * bad amount are dropped, so a hand-edited link never reaches the server with a value it would refuse.
 */
function useOutstandingUrl() {
  const u = useRegisterUrl();
  const today = todayIso();
  const rawAsOf = u.choice('asOf');
  const asOf = isIsoDate(rawAsOf) && rawAsOf < today ? rawAsOf : undefined;
  const view: View = u.oneOf('view', VIEWS) ?? 'party';
  const basis: Basis = u.oneOf('basis', BASES) ?? 'due_date';
  const sort = u.oneOf('sort', view === 'party' ? PARTY_OUTSTANDING_SORTS : BILL_OUTSTANDING_SORTS);
  const bucket = view === 'bill' ? u.oneOf('bucket', BILL_BUCKET_KEYS) : null;
  const rawParty = u.choice('partyId');
  const partyId = rawParty && UUID.test(rawParty) ? rawParty : null;
  const rawMin = u.choice('minAmount');
  const minAmount = rawMin && MONEY_INPUT.test(rawMin) ? rawMin : null;
  const search = u.choice('search');
  const overdueOnly = u.flag('overdueOnly');

  const setView = (next: View) =>
    u.update((p) => {
      if (next === 'party') p.delete('view');
      else p.set('view', next);
      p.delete('sort');
      p.delete('bucket');
    });
  const setSort = (key: string) => u.setChoice('sort', key);
  const setBucket = (key: BillBucket | null) => u.setChoice('bucket', key);
  const setAsOf = (iso: string) => u.setChoice('asOf', isIsoDate(iso) && iso < today ? iso : null);
  const setBasis = (next: Basis) =>
    u.update((p) => {
      if (next === 'due_date') p.delete('basis');
      else p.set('basis', next);
      p.delete('bucket');
    });

  /** The query string of a link to the bill view of one party, as at the same date and basis. */
  const billsSearch = (id: string) => {
    const p = new URLSearchParams(u.params);
    p.set('view', 'bill');
    p.set('partyId', id);
    p.delete('sort');
    p.delete('bucket');
    p.delete('page');
    return `?${p.toString()}`;
  };

  return { u, today, asOf, view, basis, sort, bucket, partyId, minAmount, search, overdueOnly, setView, setSort, setBucket, setAsOf, setBasis, billsSearch };
}

type OutstandingUrl = ReturnType<typeof useOutstandingUrl>;

/** A search box that writes to the URL after a short pause, so typing never fires a request per key. */
function useUrlSearch(url: OutstandingUrl): [string, (v: string) => void] {
  const [text, setText] = useState(url.search ?? '');
  const latest = useRef(url);
  useEffect(() => {
    latest.current = url;
  });
  useEffect(() => {
    const id = setTimeout(() => {
      const next = text.trim();
      if (next !== (latest.current.u.choice('search') ?? '')) latest.current.u.setChoice('search', next === '' ? null : next);
    }, 300);
    return () => clearTimeout(id);
  }, [text]);
  return [text, setText];
}

function MinAmountField({ url }: { url: OutstandingUrl }) {
  const { t } = useAppTranslation('reports');
  const id = useId();
  const [text, setText] = useState(url.minAmount ?? '');
  const valid = text === '' || MONEY_INPUT.test(text);
  const commit = () => {
    if (!valid) return;
    url.u.setChoice('minAmount', text === '' ? null : text);
  };
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{t('outstanding.filter.minAmount')}</Label>
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        placeholder="0.00"
        aria-invalid={!valid}
        title={t('outstanding.filter.minAmountHint')}
        onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        className="h-9 w-full text-sm tabular-nums sm:w-36"
      />
    </div>
  );
}

type TileKey = 'total' | 'overdue' | 'notDue' | 'onAccount';
const TILE_LOOK: Record<TileKey, { icon: LucideIcon; tone: StatCardTone }> = {
  total: { icon: ReceiptText, tone: 'primary' },
  overdue: { icon: AlertTriangle, tone: 'danger' },
  notDue: { icon: Clock, tone: 'info' },
  onAccount: { icon: Wallet, tone: 'success' },
};

interface Tile {
  key: TileKey;
  label: string;
  value: string;
  description?: string;
  /** Nothing late: the calm colour, not an alarm. */
  none?: boolean;
}

function Tiles({ items }: { items: readonly Tile[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <StatCard
          key={item.key}
          label={item.label}
          value={item.value}
          icon={TILE_LOOK[item.key].icon}
          tone={item.none ? 'primary' : TILE_LOOK[item.key].tone}
          {...(item.description ? { description: item.description } : {})}
        />
      ))}
    </div>
  );
}

interface BucketStripProps {
  basis: Basis;
  amounts: Record<BillBucket, string>;
  active: BillBucket | null;
  /** Without it the strip is a plain read-out (party view). */
  onSelect?: (bucket: BillBucket | null) => void;
}

/** The ageing strip (T-1725 D4): one tile per bucket; in the bill view clicking one filters to that bucket, clicking it again clears. */
function BucketStrip({ basis, amounts, active, onSelect }: BucketStripProps) {
  const { t } = useAppTranslation('reports');
  const keys: BillBucket[] = [...(basis === 'due_date' ? (['not_due'] as const) : []), ...BUCKET_COLUMN_KEYS];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" role={onSelect ? 'group' : undefined} aria-label={t('outstanding.filter.bucket')}>
      {keys.map((key) => {
        const body = (
          <>
            <span className="text-xs font-medium text-text-muted">{t(`ageing.buckets.${key}`)}</span>
            <span className="text-base font-semibold tabular-nums text-text">{formatMoney(amounts[key])}</span>
          </>
        );
        if (!onSelect) return <div key={key} className={cn(TILE_CLASS, 'border-border')}>{body}</div>;
        const on = active === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? null : key)}
            className={cn(
              TILE_CLASS,
              'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              on ? 'border-primary bg-primary-subtle' : 'border-border hover:bg-surface-muted',
            )}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}

interface FrameProps {
  reportKey: ReportKey;
  asOf: string;
  query: { isLoading: boolean; error: unknown; refetch: () => unknown; data?: { meta: { warnings?: readonly ReportWarning[] | undefined } } | undefined };
  exportParams: Record<string, unknown>;
  summary: readonly { label: string; value: string }[];
  filterSummary: string;
  filters: ReactNode;
  children: ReactNode;
}

function OutstandingFrame({ reportKey, asOf, query, exportParams, summary, filterSummary, filters, children }: FrameProps) {
  const { t } = useAppTranslation('reports');
  return (
    <ReportViewer
      reportKey={reportKey}
      subtitle={<ReportPeriodMeta to={asOf} />}
      params={exportParams}
      summary={[{ label: t('export.summary.asOf'), value: formatDate(asOf) }, ...summary]}
      warnings={query.data?.meta.warnings}
      isLoading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
      filters={<ReportFilterBar summary={filterSummary}>{<div className="flex flex-wrap items-end gap-3">{filters}</div>}</ReportFilterBar>}
    >
      {children}
    </ReportViewer>
  );
}

function OutstandingBody({ side }: { side: OutstandingSide }) {
  const { t } = useAppTranslation('reports');
  const url = useOutstandingUrl();
  const { u, today, asOf, view, basis, sort, bucket, partyId, minAmount, search, overdueOnly } = url;
  const asOfId = useId();
  const [searchText, setSearchText] = useUrlSearch(url);
  const partyName = usePartyName(partyId);
  const navigate = useNavigate();
  const [templateOpen, setTemplateOpen] = useState(false);
  const canEditTemplate = useAllPermissions(['settings.edit', 'reports.view', 'sales.view']);

  const filterParams = {
    ...(asOf ? { asOf } : {}),
    basis,
    ...(partyId ? { partyId } : {}),
    ...(search ? { search } : {}),
    ...(overdueOnly ? { overdueOnly: true } : {}),
    ...(minAmount ? { minAmount } : {}),
    ...(bucket ? { bucket } : {}),
    ...(sort ? { sort } : {}),
  };
  const exportParams: Record<string, unknown> = { ...filterParams, view };
  const paging = { page: u.page, pageSize: u.pageSize };
  const parties = useOutstandingParties(side, { ...filterParams, ...paging }, view === 'party');
  const bills = useOutstandingBills(side, { ...filterParams, ...paging }, view === 'bill');
  const query = view === 'party' ? parties : bills;
  const shownAsOf = asOf ?? today;

  const partyColumns = ((): RegisterColumn<PartyFlat>[] => {
    const money = (key: string): Pick<RegisterColumn<PartyFlat>, 'render'> => ({
      render: (row) => <SignedMoney value={String(row.data[key as keyof PartyFlat])} side={side} />,
    });
    return [
      {
        key: 'name',
        header: t('outstanding.col.party'),
        renderHeader: () => <SortHeader label={t('outstanding.col.party')} active={sort === 'name'} onSelect={() => url.setSort('name')} />,
        render: (row) => (
          <div className="flex flex-col">
            <Link
              to={{ search: url.billsSearch(row.data.partyId) }}
              className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.data.name}
            </Link>
            <PartyTrackingMeta lastReminderAt={row.data.lastReminderAt} openFollowUp={row.data.openFollowUp} />
          </div>
        ),
      },
      { key: 'gstin', header: t('outstanding.col.gstin'), optional: true },
      ...(basis === 'due_date' ? [{ key: 'notDue', header: t('ageing.buckets.not_due'), kind: 'money' as const, ...money('notDue') }] : []),
      ...AGEING_BUCKETS.map((b): RegisterColumn<PartyFlat> => ({ key: b.key, header: t(`ageing.buckets.${b.key}`), kind: 'money', ...money(b.key) })),
      {
        key: 'onAccount',
        header: t('outstanding.col.onAccount'),
        kind: 'money',
        renderHeader: () => (
          <span title={t('outstanding.col.onAccountHint')} className="cursor-help underline decoration-dotted underline-offset-4">
            {t('outstanding.col.onAccount')}
          </span>
        ),
        render: (row) => (
          <span className="text-text-muted">
            <SignedMoney value={row.data.onAccount} side={side} />
          </span>
        ),
      },
      {
        key: 'netOutstanding',
        header: t('outstanding.col.net'),
        kind: 'money',
        renderHeader: () => <SortHeader label={t('outstanding.col.net')} active={(sort ?? 'net_outstanding') === 'net_outstanding'} onSelect={() => url.setSort('net_outstanding')} />,
        render: (row) => (
          <span className="font-semibold">
            <SignedMoney value={row.data.netOutstanding} side={side} />
          </span>
        ),
      },
      {
        key: 'maxOverdueDays',
        header: t('outstanding.col.oldest'),
        align: 'left',
        renderHeader: () => <SortHeader label={t('outstanding.col.oldest')} active={sort === 'max_overdue'} onSelect={() => url.setSort('max_overdue')} />,
        render: (row) =>
          row.data.oldestDueDate ? (
            <span className="whitespace-nowrap tabular-nums">
              {formatDate(row.data.oldestDueDate)}
              {basis === 'due_date' && row.data.maxOverdueDays > 0 ? (
                <span className={cn('ml-2', overdueTone(row.data.maxOverdueDays) || 'text-text-muted')}>
                  {t('outstanding.overdueDays', { count: row.data.maxOverdueDays })}
                </span>
              ) : null}
            </span>
          ) : null,
      },
      {
        key: 'actions',
        header: t('outstanding.col.actions'),
        align: 'right',
        render: (row) => <PartyRowActions partyId={row.data.partyId} partyName={row.data.name} side={side} onViewBills={(id) => void navigate({ search: url.billsSearch(id) })} />,
      },
    ];
  })();

  const billCols = useBillColumns(side, { active: sort ?? 'due_date', onSelect: url.setSort });

  const partyRows = useMemo(() => layoutRows<PartyFlat>((parties.data?.data ?? []).map(flatten), (r) => r.partyId, undefined, undefined), [parties.data]);
  const billRows = useMemo(() => layoutRows<OutstandingBillRow>(bills.data?.data ?? [], (r) => `${r.targetType}:${r.targetId}`, undefined, undefined), [bills.data]);

  const sortLabel = (key: string) => t(`outstanding.col.${key === 'name' || key === 'party' ? 'party' : key === 'net_outstanding' ? 'net' : key === 'max_overdue' ? 'oldest' : key === 'due_date' ? 'dueDate' : key === 'balance' ? 'balance' : 'date'}`);
  const summary = [
    { label: t('outstanding.summary.side'), value: side === 'receivable' ? t('outstanding.summary.receivable') : t('outstanding.summary.payable') },
    { label: t('outstanding.summary.view'), value: view === 'party' ? t('outstanding.filter.viewParty') : t('outstanding.filter.viewBill') },
    { label: t('outstanding.summary.basis'), value: basis === 'due_date' ? t('outstanding.filter.basisDue') : t('outstanding.filter.basisDoc') },
    ...(partyName ? [{ label: t('outstanding.summary.party'), value: partyName }] : []),
    ...(search ? [{ label: t('outstanding.summary.search'), value: search }] : []),
    ...(overdueOnly ? [{ label: t('outstanding.summary.overdueOnly'), value: t('outstanding.summary.yes') }] : []),
    ...(minAmount ? [{ label: t('outstanding.summary.minAmount'), value: formatMoney(minAmount) }] : []),
    ...(bucket ? [{ label: t('outstanding.summary.bucket'), value: t(`ageing.buckets.${bucket}`) }] : []),
    ...(sort ? [{ label: t('registers.filter.sort'), value: sortLabel(sort) }] : []),
  ];

  const filters = (
    <>
      <div className="flex flex-col gap-1">
        <Label htmlFor={asOfId}>{t('outstanding.filter.asOf')}</Label>
        <Input
          id={asOfId}
          type="date"
          value={shownAsOf}
          max={today}
          onChange={(e) => url.setAsOf(e.target.value)}
          className="h-9 w-full text-sm sm:w-40"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label>{t('outstanding.filter.basis')}</Label>
        <SegmentedControl
          aria-label={t('outstanding.filter.basis')}
          options={[
            { value: 'due_date', label: t('outstanding.filter.basisDue') },
            { value: 'doc_date', label: t('outstanding.filter.basisDoc') },
          ]}
          value={basis}
          onValueChange={(v) => url.setBasis(v as Basis)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label>{t('outstanding.filter.view')}</Label>
        <SegmentedControl
          aria-label={t('outstanding.filter.view')}
          options={[
            { value: 'party', label: t('outstanding.filter.viewParty') },
            { value: 'bill', label: t('outstanding.filter.viewBill') },
          ]}
          value={view}
          onValueChange={(v) => url.setView(v as View)}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <Label>{t('outstanding.filter.search')}</Label>
        <SearchInput
          value={searchText}
          onChange={setSearchText}
          placeholder={view === 'party' ? t('outstanding.filter.searchParty') : t('outstanding.filter.searchBill')}
          aria-label={t('outstanding.filter.search')}
          className="w-full min-w-[12rem] sm:w-64"
        />
      </div>
      <MinAmountField key={minAmount ?? ''} url={url} />
      <label className="flex h-9 items-center gap-2 text-sm">
        <Checkbox checked={overdueOnly} onChange={(e) => u.setFlag('overdueOnly', e.target.checked)} />
        {t('outstanding.filter.overdueOnly')}
      </label>
      {side === 'receivable' && canEditTemplate ? (
        <>
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setTemplateOpen(true)}>
            {t('reminders.action.template')}
          </Button>
          {templateOpen ? <ReminderTemplateDialog open onOpenChange={setTemplateOpen} /> : null}
        </>
      ) : null}
      {partyId ? (
        <button
          type="button"
          onClick={() => u.setChoice('partyId', null)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-primary-subtle px-3 text-sm text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={t('outstanding.filter.clearParty')}
        >
          {partyName ?? t('outstanding.filter.party')}
          <X aria-hidden="true" className="h-3.5 w-3.5" />
          <span className="sr-only">{t('outstanding.filter.clearParty')}</span>
        </button>
      ) : null}
    </>
  );

  const empty = <EmptyState title={t(`outstanding.empty.${side}.title`)} description={t(`outstanding.empty.${side}.body`)} />;
  let body: ReactNode = null;

  if (view === 'party' && parties.data) {
    const totals = parties.data.totals;
    const overdue = sumMoney(BUCKET_COLUMN_KEYS.map((k) => totals.buckets[k]));
    const tiles: Tile[] = [
      { key: 'total', label: t('outstanding.tile.total'), value: formatMoney(totals.openTotal), description: t('outstanding.tile.parties', { count: totals.partyCount }) },
      ...(basis === 'due_date'
        ? [
            { key: 'overdue' as const, label: t('outstanding.tile.overdue'), value: formatMoney(overdue), none: compareMoney(overdue, '0') <= 0 },
            { key: 'notDue' as const, label: t('outstanding.tile.notDue'), value: formatMoney(totals.notDue) },
          ]
        : []),
      { key: 'onAccount', label: t('outstanding.tile.onAccount'), value: formatMoney(totals.onAccount), description: t('outstanding.tile.onAccountHint') },
    ];
    const amounts: Record<BillBucket, string> = { not_due: totals.notDue, ...totals.buckets };
    const flatTotals = { notDue: totals.notDue, ...totals.buckets, onAccount: totals.onAccount, netOutstanding: totals.netOutstanding };
    body = (
      <div className="flex flex-col gap-4">
        <Tiles items={tiles} />
        <BucketStrip basis={basis} amounts={amounts} active={null} />
        {parties.data.data.length === 0 ? (
          empty
        ) : (
          <RegisterTable<PartyFlat>
            reportKey={`${side}_party`}
            caption={t(`outstanding.caption.party.${side}`)}
            columns={partyColumns}
            rows={partyRows}
            totals={flatTotals}
            totalLabel={t('outstanding.totalParties', { count: totals.partyCount })}
            paging={parties.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={basis === 'due_date' ? t('outstanding.note.party') : t('outstanding.note.partyDoc')}
          />
        )}
      </div>
    );
  } else if (view === 'bill' && bills.data) {
    const totals = bills.data.totals;
    const overdue = sumMoney(BUCKET_COLUMN_KEYS.map((k) => totals.buckets[k]));
    const tiles: Tile[] = [
      { key: 'total', label: t('outstanding.tile.total'), value: formatMoney(totals.total), description: t('outstanding.tile.bills', { count: totals.count }) },
      ...(basis === 'due_date'
        ? [
            { key: 'overdue' as const, label: t('outstanding.tile.overdue'), value: formatMoney(overdue), none: compareMoney(overdue, '0') <= 0 },
            { key: 'notDue' as const, label: t('outstanding.tile.notDue'), value: formatMoney(totals.notDue) },
          ]
        : []),
    ];
    const amounts: Record<BillBucket, string> = { not_due: totals.notDue, ...totals.buckets };
    body = (
      <div className="flex flex-col gap-4">
        <Tiles items={tiles} />
        <BucketStrip basis={basis} amounts={amounts} active={bucket} onSelect={url.setBucket} />
        {bills.data.data.length === 0 ? (
          empty
        ) : (
          <RegisterTable<OutstandingBillRow>
            reportKey={`${side}_bill`}
            caption={t(`outstanding.caption.bill.${side}`)}
            columns={billCols}
            rows={billRows}
            totals={{ balance: totals.total }}
            totalLabel={t('outstanding.totalBills', { count: totals.count })}
            paging={bills.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('outstanding.note.bill')}
          />
        )}
      </div>
    );
  } else if (query.isLoading) {
    body = <Skeleton className="h-40 w-full" />;
  }

  return (
    <OutstandingFrame
      reportKey={side === 'receivable' ? 'receivables' : 'payables'}
      asOf={shownAsOf}
      query={query}
      exportParams={exportParams}
      summary={summary}
      filterSummary={`${formatDate(shownAsOf)} - ${view === 'party' ? t('outstanding.filter.viewParty') : t('outstanding.filter.viewBill')}`}
      filters={filters}
    >
      {body}
    </OutstandingFrame>
  );
}

/** `/outstanding/receivables` (T-1725 D2-D4): who owes you, by party or by bill, aged as at any date. */
export function ReceivablesPage() {
  return (
    <OutstandingGate reportKey="receivables">
      <OutstandingBody side="receivable" />
    </OutstandingGate>
  );
}

/** `/outstanding/payables`: what you owe suppliers, by party or by bill, aged as at any date. */
export function PayablesPage() {
  return (
    <OutstandingGate reportKey="payables">
      <OutstandingBody side="payable" />
    </OutstandingGate>
  );
}

