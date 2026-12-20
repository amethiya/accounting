import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { ReportFilterBar, ReportHeader, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Button, Checkbox, ReportErrorState, SegmentedControl, Skeleton } from '../../shared/ui/index.js';
import { ReportActions } from '../../widgets/report-viewer/index.js';
import { TrialBalance } from '../../widgets/trial-balance/index.js';

/**
 * `/accounting/trial-balance` (T-0806): the range, the view, which groups are open and any group
 * filter all live in the URL, so a drill-down and the browser's Back button return to the same view.
 */
export function TrialBalancePage() {
  const { t } = useAccountingTranslation();
  const { t: tr } = useAppTranslation('reports');
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const [params, setParams] = useSearchParams();

  const view = params.get('view') === 'ledger' ? 'ledger' : 'group';
  const showZero = params.get('showZero') === 'true';
  const groupFilter = params.get('group');
  const toggled = useMemo(() => new Set((params.get('x') ?? '').split(',').filter(Boolean)), [params]);

  function update(mutate: (next: URLSearchParams) => void) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      mutate(next);
      return next;
    });
  }

  function toggle(groupId: string) {
    update((next) => {
      const set = new Set((next.get('x') ?? '').split(',').filter(Boolean));
      if (set.has(groupId)) set.delete(groupId);
      else set.add(groupId);
      if (set.size === 0) next.delete('x');
      else next.set('x', [...set].join(','));
    });
  }

  if (settings.error) {
    return <ReportErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('accounting:trialBalance.what')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title={t('accounting:trialBalance.title')}
        description={t('accounting:trialBalance.description')}
        meta={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
        actions={
          <ReportActions
            reportKey="trial_balance"
            params={{ dateFrom: range.dateFrom, dateTo: range.dateTo, view, showZero }}
            summary={[
              { label: tr('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
              { label: tr('export.summary.view'), value: view === 'ledger' ? tr('export.summary.viewLedger') : tr('export.summary.viewGroup') },
              { label: tr('export.summary.showZero'), value: showZero ? tr('export.summary.yes') : tr('export.summary.no') },
            ]}
          />
        }
      />
      {settings.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ReportFilterBar summary={t('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
          <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              aria-label={t('accounting:trialBalance.view.label')}
              options={[
                { value: 'group', label: t('accounting:trialBalance.view.group') },
                { value: 'ledger', label: t('accounting:trialBalance.view.ledger') },
              ]}
              value={view}
              onValueChange={(v) =>
                update((next) => {
                  if (v === 'ledger') next.set('view', 'ledger');
                  else next.delete('view');
                  next.delete('group');
                })
              }
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={showZero}
                onChange={(e) => update((next) => (e.target.checked ? next.set('showZero', 'true') : next.delete('showZero')))}
              />
              {t('accounting:trialBalance.showZero')}
            </label>
          </div>
        </ReportFilterBar>
      )}
      {view === 'ledger' && groupFilter ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-text-muted">{t('accounting:trialBalance.filteredByGroup')}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => update((next) => next.delete('group'))}>
            {t('accounting:trialBalance.clearGroup')}
          </Button>
        </div>
      ) : null}
      {settings.isLoading ? null : (
        <TrialBalance
          dateFrom={range.dateFrom}
          dateTo={range.dateTo}
          view={view}
          showZero={showZero}
          toggled={toggled}
          onToggle={toggle}
          groupFilter={groupFilter}
          onDrillGroup={(id) =>
            update((next) => {
              next.set('view', 'ledger');
              next.set('group', id);
            })
          }
        />
      )}
    </div>
  );
}
