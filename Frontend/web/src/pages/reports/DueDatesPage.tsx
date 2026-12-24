import { DUE_DATES_MAX_DAYS } from '@books/shared';
import type { OutstandingBillRow, OutstandingSide } from '@books/shared';
import { useId, useMemo } from 'react';

import { OutstandingGate } from './OutstandingLayout.js';
import { useBillColumns } from './outstandingParts.js';
import { usePartyName, useRegisterUrl } from './registerHooks.js';
import { useDueDates, useReportCatalogItem } from '../../entities/report/index.js';
import { ReportFilterBar, ReportPeriodMeta } from '../../features/pick-report-range/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { addDaysIso, formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Checkbox, EmptyState, Input, Label, SegmentedControl } from '../../shared/ui/index.js';
import { ReportTable, ReportViewer, formatReportCell } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

const WINDOWS = ['thisWeek', 'next7', 'thisMonth', 'custom'] as const;
type WindowKey = (typeof WINDOWS)[number];

/** Whole days from `from` to `to` inclusive, on ISO dates (no timezone: both are calendar days). */
function spanDays(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty ?? 0, (tm ?? 1) - 1, td ?? 1) - Date.UTC(fy ?? 0, (fm ?? 1) - 1, fd ?? 1)) / 86_400_000) + 1;
}

/** The dates of a preset window, relative to today (T-1725 D5). A week runs Monday to Sunday. */
function presetWindow(key: Exclude<WindowKey, 'custom'>, today: string): { from: string; to: string } {
  const [y, m, d] = today.split('-').map(Number);
  const base = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  if (key === 'next7') return { from: today, to: addDaysIso(today, 6) };
  if (key === 'thisMonth') {
    const first = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1));
    const last = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0));
    return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
  }
  const sinceMonday = (base.getUTCDay() + 6) % 7;
  const monday = addDaysIso(today, -sinceMonday);
  return { from: monday, to: addDaysIso(monday, 6) };
}

/** A grouping or closing row of the due-date table; everything else is a bill row. */
type DueRow = OutstandingBillRow & { __label?: string };

function useSideChoices() {
  const receivable = Boolean(useReportCatalogItem('receivables'));
  const payable = Boolean(useReportCatalogItem('payables'));
  return [...(receivable ? (['receivable'] as const) : []), ...(payable ? (['payable'] as const) : [])];
}

function DueDatesBody() {
  const { t } = useAppTranslation('reports');
  const u = useRegisterUrl();
  const today = todayIso();
  const fromId = useId();
  const toId = useId();
  const sides = useSideChoices();
  const sideParam = u.oneOf('side', ['receivable', 'payable'] as const);
  // The side in force is one the catalogue allows; with only one allowed, there is nothing to choose.
  const side: OutstandingSide | null = sideParam && sides.includes(sideParam) ? sideParam : (sides[0] ?? null);
  const windowKey: WindowKey = u.oneOf('window', WINDOWS) ?? 'thisWeek';
  const rawFrom = u.choice('from');
  const rawTo = u.choice('to');
  const preset = windowKey === 'custom' ? null : presetWindow(windowKey, today);
  const from = preset?.from ?? (isIsoDate(rawFrom) ? rawFrom : today);
  const to = preset?.to ?? (isIsoDate(rawTo) ? rawTo : addDaysIso(from, 6));
  const includeOverdue = u.choice('includeOverdue') !== 'false';
  const rawParty = u.choice('partyId');
  const partyId = rawParty && /^[0-9a-f-]{36}$/i.test(rawParty) ? rawParty : undefined;
  const partyName = usePartyName(partyId ?? null);

  const tooLong = spanDays(from, to) > DUE_DATES_MAX_DAYS;
  const reversed = from > to;
  const problem = reversed ? t('dueDates.rangeReversed') : tooLong ? t('dueDates.rangeTooLong', { days: DUE_DATES_MAX_DAYS }) : null;

  const params = { side: side ?? 'receivable', from, to, includeOverdue, ...(partyId ? { partyId } : {}) };
  const query = useDueDates(params, side !== null && !problem);
  const columns = useBillColumns(params.side);

  const setWindow = (key: WindowKey) =>
    u.update((p) => {
      p.set('window', key);
      if (key === 'custom') {
        p.set('from', from);
        p.set('to', to);
      } else {
        p.delete('from');
        p.delete('to');
      }
    });

  // One table: the overdue block first, then each day, each closed by its total (T-1725 D5).
  const rows = useMemo<ReportTableRow<DueRow>[]>(() => {
    const data = query.data;
    if (!data) return [];
    const out: ReportTableRow<DueRow>[] = [];
    const blank = (id: string, label: string): DueRow => ({ __label: label, targetId: id }) as unknown as DueRow;
    const block = (id: string, label: string, items: readonly OutstandingBillRow[], total: string, totalLabel: string) => {
      if (items.length === 0) return;
      out.push({ id: `${id}:head`, kind: 'group', data: blank(id, label) });
      for (const item of items) out.push({ id: `${id}:${item.targetType}:${item.targetId}`, kind: 'data', data: item });
      out.push({ id: `${id}:total`, kind: 'subtotal', data: { ...blank(id, totalLabel), balance: total } as DueRow });
    };
    block('overdue', t('dueDates.overdueBlockCount', { count: data.overdue.count }), data.overdue.items, data.overdue.total, t('dueDates.overdueTotal'));
    for (const day of data.days) block(`day-${day.date}`, formatDate(day.date), day.items, day.total, t('dueDates.dayTotal', { date: formatDate(day.date) }));
    return out;
  }, [query.data, t]);

  // Group and subtotal rows carry a label in the first column and the day's total under Balance; data rows use the shared bill cells.
  const tableColumns = useMemo<ReportTableColumn<DueRow>[]>(
    () =>
      columns.map((col, i) => ({
        ...col,
        render: (row: ReportTableRow<DueRow>) => {
          if (row.kind === 'data') return col.render ? col.render(row as ReportTableRow<OutstandingBillRow>) : formatReportCell(col.kind ?? 'text', row.data[col.key as keyof DueRow]);
          if (i === 0) return <span className="font-semibold">{row.data.__label}</span>;
          return col.key === 'balance' && row.kind === 'subtotal' ? formatMoney(row.data.balance) : null;
        },
      })),
    [columns],
  );

  const sideOptions = sides.map((s) => ({ value: s, label: t(`dueDates.side.${s}`) }));
  const windowText = `${formatDate(from)} - ${formatDate(to)}`;
  const exportParams: Record<string, unknown> = params;
  const filters = (
    <>
      {sides.length > 1 ? (
        <div className="flex flex-col gap-1">
          <Label>{t('dueDates.side.label')}</Label>
          <SegmentedControl aria-label={t('dueDates.side.label')} options={sideOptions} value={side ?? 'receivable'} onValueChange={(v) => u.setChoice('side', v)} />
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label>{t('dueDates.window.label')}</Label>
        <SegmentedControl
          aria-label={t('dueDates.window.label')}
          options={WINDOWS.map((w) => ({ value: w, label: t(`dueDates.window.${w}`) }))}
          value={windowKey}
          onValueChange={(v) => setWindow(v as WindowKey)}
        />
      </div>
      {windowKey === 'custom' ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={fromId}>{t('dueDates.window.from')}</Label>
            <Input id={fromId} type="date" value={from} onChange={(e) => u.setChoice('from', isIsoDate(e.target.value) ? e.target.value : null)} className="h-9 w-full text-sm sm:w-40" />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={toId}>{t('dueDates.window.to')}</Label>
            <Input id={toId} type="date" value={to} min={from} onChange={(e) => u.setChoice('to', isIsoDate(e.target.value) ? e.target.value : null)} className="h-9 w-full text-sm sm:w-40" />
          </div>
        </>
      ) : null}
      <label className="flex h-9 items-center gap-2 text-sm">
        <Checkbox checked={includeOverdue} onChange={(e) => u.setChoice('includeOverdue', e.target.checked ? null : 'false')} />
        {t('dueDates.includeOverdue')}
      </label>
    </>
  );

  const data = query.data;
  const nothing = data && data.overdue.items.length === 0 && data.days.every((d) => d.items.length === 0);

  return (
    <ReportViewer
      reportKey="due_dates"
      subtitle={<ReportPeriodMeta from={from} to={to} />}
      params={exportParams}
      summary={[
        { label: t('dueDates.summary.side'), value: t(`dueDates.side.${params.side}`) },
        { label: t('dueDates.summary.window'), value: windowText },
        { label: t('outstanding.filter.party'), value: partyName ?? t('registers.filter.allCustomers') },
        { label: t('dueDates.includeOverdue'), value: includeOverdue ? t('export.summary.yes') : t('export.summary.no') },
      ]}
      warnings={data?.meta.warnings}
      isLoading={query.isLoading}
      error={problem ? undefined : query.error}
      onRetry={() => void query.refetch()}
      filters={<ReportFilterBar summary={windowText}>{<div className="flex flex-wrap items-end gap-3">{filters}</div>}</ReportFilterBar>}
    >
      {problem ? (
        <Alert tone="warning" title={problem} />
      ) : data ? (
        nothing ? (
          <EmptyState title={t('dueDates.empty.title')} description={t('dueDates.empty.body')} />
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">{t('dueDates.note')}</p>
            <ReportTable<DueRow> columns={tableColumns} rows={rows} caption={t('dueDates.caption')} />
          </div>
        )
      ) : null}
    </ReportViewer>
  );
}

/** `/outstanding/due-dates` (T-1725 D5): what falls due in a window, overdue first, then day by day with day totals. */
export function DueDatesPage() {
  return (
    <OutstandingGate reportKey="due_dates">
      <DueDatesBody />
    </OutstandingGate>
  );
}

