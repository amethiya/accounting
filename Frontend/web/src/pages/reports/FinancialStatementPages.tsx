import { useMemo } from 'react';

import { ReportGate } from './ReportGate.js';
import { useReportUrl } from './useReportUrl.js';
import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useBalanceSheet, useProfitAndLoss } from '../../entities/report/index.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../shared/lib/dates.js';
import { Button, Checkbox, EmptyState, Input, Label, Skeleton } from '../../shared/ui/index.js';
import { BalanceSheetStatement, PnlStatement } from '../../widgets/financial-statements/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

/** Which groups are open: the set of toggled ids and the expand-all switch live in the URL (`x`, `all`). */
function useGroupToggles() {
  const { params, update } = useReportUrl();
  const expandAll = params.get('all') === 'true';
  const toggled = useMemo(() => new Set((params.get('x') ?? '').split(',').filter(Boolean)), [params]);
  const onToggle = (id: string) =>
    update((next) => {
      const set = new Set((next.get('x') ?? '').split(',').filter(Boolean));
      if (set.has(id)) set.delete(id);
      else set.add(id);
      if (set.size === 0) next.delete('x');
      else next.set('x', [...set].join(','));
    }, false);
  const setExpandAll = (all: boolean) =>
    update((next) => {
      next.delete('x');
      if (all) next.set('all', 'true');
      else next.delete('all');
    }, false);
  return { expandAll, toggled, onToggle, setExpandAll };
}

/** `/reports/profit-and-loss` (T-1722 D4). */
export function ProfitAndLossPage() {
  return (
    <ReportGate reportKey="profit_and_loss">
      <ProfitAndLossBody />
    </ReportGate>
  );
}

function ProfitAndLossBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const { flag, setFlag } = useReportUrl();
  const { expandAll, toggled, onToggle, setExpandAll } = useGroupToggles();
  const monthly = flag('monthly');
  const showZero = flag('showZero');
  const query = useProfitAndLoss({ ...range, columns: monthly ? 'monthly' : 'total', showZero });

  const empty =
    query.data &&
    query.data.trading.debit.length + query.data.trading.credit.length + query.data.pnl.debit.length + query.data.pnl.credit.length === 0;

  return (
    <ReportViewer
      reportKey="profit_and_loss"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={{ ...range, columns: monthly ? 'monthly' : 'total', showZero }}
      summary={[
        { label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
        { label: t('export.summary.columns'), value: monthly ? t('export.summary.monthly') : t('export.summary.totalOnly') },
        { label: t('export.summary.showZero'), value: showZero ? t('export.summary.yes') : t('export.summary.nonZeroOnly') },
      ]}
      warnings={query.data?.meta.warnings}
      isLoading={query.isLoading || settings.isLoading}
      error={query.error ?? settings.error}
      onRetry={() => void query.refetch()}
      filters={
        settings.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
            <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={monthly} onChange={(e) => setFlag('monthly', e.target.checked)} />
                {t('pnl.monthly')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={showZero} onChange={(e) => setFlag('showZero', e.target.checked)} />
                {t('pnl.showZero')}
              </label>
              <Button type="button" size="sm" variant="outline" onClick={() => setExpandAll(!expandAll)}>
                {expandAll ? t('statement.collapseAll') : t('statement.expandAll')}
              </Button>
            </div>
          </ReportFilterBar>
        )
      }
    >
      {empty ? (
        <EmptyState title={t('pnl.empty.title')} description={t('pnl.empty.body')} />
      ) : query.data ? (
        <PnlStatement data={query.data} toggled={toggled} expandAll={expandAll} onToggle={onToggle} />
      ) : null}
    </ReportViewer>
  );
}

/** `/reports/balance-sheet` (T-1722 D5). */
export function BalanceSheetPage() {
  return (
    <ReportGate reportKey="balance_sheet">
      <BalanceSheetBody />
    </ReportGate>
  );
}

function BalanceSheetBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('today', startMonth);
  const { params, update, flag, setFlag } = useReportUrl();
  const { expandAll, toggled, onToggle, setExpandAll } = useGroupToggles();
  const asOf = range.dateTo;
  const rawCompare = params.get('compare');
  const compareAsOf = isIsoDate(rawCompare) && rawCompare !== asOf ? rawCompare : undefined;
  const showZero = flag('showZero');
  const query = useBalanceSheet({ asOf, ...(compareAsOf ? { compareAsOf } : {}), showZero });

  return (
    <ReportViewer
      reportKey="balance_sheet"
      subtitle={<ReportPeriodMeta to={asOf} />}
      params={{ asOf, ...(compareAsOf ? { compareAsOf } : {}), showZero }}
      summary={[
        { label: t('export.summary.asOf'), value: formatDate(asOf) },
        ...(compareAsOf ? [{ label: t('export.summary.compareWith'), value: formatDate(compareAsOf) }] : []),
        { label: t('export.summary.showZero'), value: showZero ? t('export.summary.yes') : t('export.summary.nonZeroOnly') },
      ]}
      warnings={query.data?.meta.warnings}
      isLoading={query.isLoading || settings.isLoading}
      error={query.error ?? settings.error}
      onRetry={() => void query.refetch()}
      filters={
        settings.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ReportFilterBar summary={ta('accounting:range.summaryAsOf', { date: formatDate(asOf) })}>
            <ReportRangePicker
              single
              range={range}
              onChange={(r) => setRange({ dateFrom: r.dateTo, dateTo: r.dateTo })}
              today={today}
              startMonth={startMonth}
            />
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="bs-compare">{t('balanceSheet.compareWith')}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="bs-compare"
                    type="date"
                    value={compareAsOf ?? ''}
                    onChange={(e) =>
                      update((next) => {
                        if (isIsoDate(e.target.value)) next.set('compare', e.target.value);
                        else next.delete('compare');
                      }, false)
                    }
                    className="h-9 w-40 text-sm"
                  />
                  {compareAsOf ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => update((next) => next.delete('compare'), false)}>
                      {t('balanceSheet.clearCompare')}
                    </Button>
                  ) : null}
                </div>
              </div>
              <label className="flex h-9 items-center gap-2 text-sm">
                <Checkbox checked={showZero} onChange={(e) => setFlag('showZero', e.target.checked)} />
                {t('pnl.showZero')}
              </label>
              <Button type="button" size="sm" variant="outline" onClick={() => setExpandAll(!expandAll)}>
                {expandAll ? t('statement.collapseAll') : t('statement.expandAll')}
              </Button>
            </div>
          </ReportFilterBar>
        )
      }
    >
      {query.data ? <BalanceSheetStatement data={query.data} toggled={toggled} expandAll={expandAll} onToggle={onToggle} /> : null}
    </ReportViewer>
  );
}
