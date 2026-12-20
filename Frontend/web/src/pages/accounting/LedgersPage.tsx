import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useNavigate } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { ReportFilterBar, ReportHeader, ReportPeriodMeta, ReportRangePicker, financialYearOf, useReportRange } from '../../features/pick-report-range/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Checkbox, ReportErrorState, SearchInput, Skeleton } from '../../shared/ui/index.js';
import { LedgerBalances, StatementLedgerPicker } from '../../widgets/ledger-balances/index.js';
import { ReportActions } from '../../widgets/report-viewer/index.js';

/** `/accounting/ledgers` (T-0806 D4): every ledger's balance as of a date, and a picker to open one ledger's statement. */
export function LedgersPage() {
  const { t } = useAccountingTranslation();
  const { t: tr } = useAppTranslation('reports');
  const navigate = useNavigate();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('today', startMonth);
  const [params, setParams] = useSearchParams();
  const asOf = range.dateTo;

  const search = params.get('search') ?? '';
  const [searchInput, setSearchInput] = useState(search);
  const debounced = useDebouncedValue(searchInput.trim(), 300);
  useEffect(() => {
    if (debounced === search) return;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (debounced) next.set('search', debounced);
      else next.delete('search');
      next.delete('page');
      return next;
    });
  }, [debounced, search, setParams]);

  const nonZeroOnly = params.get('nonZeroOnly') !== 'false';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = Math.max(1, Number.parseInt(params.get('pageSize') ?? '50', 10) || 50);
  const statementFrom = financialYearOf(asOf, startMonth).dateFrom;

  function update(mutate: (next: URLSearchParams) => void, resetPage = true) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      mutate(next);
      if (resetPage) next.delete('page');
      return next;
    });
  }

  if (settings.error) {
    return <ReportErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('accounting:ledgers.what')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title={t('accounting:ledgers.title')}
        description={t('accounting:ledgers.description')}
        meta={<ReportPeriodMeta to={asOf} />}
        actions={
          <ReportActions
            reportKey="ledger_balances"
            params={{ asOf, nonZeroOnly, ...(search ? { search } : {}) }}
            summary={[
              { label: tr('export.summary.asOf'), value: formatDate(asOf) },
              { label: tr('export.summary.showZero'), value: nonZeroOnly ? tr('export.summary.nonZeroOnly') : tr('export.summary.yes') },
              ...(search ? [{ label: tr('export.summary.search'), value: search }] : []),
            ]}
          />
        }
      />
      {settings.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ReportFilterBar summary={t('accounting:range.summaryAsOf', { date: formatDate(asOf) })}>
          <ReportRangePicker
            single
            range={range}
            onChange={(r) => setRange({ dateFrom: r.dateTo, dateTo: r.dateTo })}
            today={today}
            startMonth={startMonth}
          />
          <div className="flex flex-wrap items-center gap-3">
            <StatementLedgerPicker selected={null} asOf={asOf} onSelect={(id) => void navigate(`/accounting/ledgers/${id}?dateFrom=${statementFrom}&dateTo=${asOf}`)} />
            <SearchInput
              value={searchInput}
              onChange={setSearchInput}
              placeholder={t('accounting:ledgers.searchPlaceholder')}
              className="w-full sm:w-56"
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={nonZeroOnly}
                onChange={(e) => update((next) => (e.target.checked ? next.delete('nonZeroOnly') : next.set('nonZeroOnly', 'false')))}
              />
              {t('accounting:ledgers.nonZeroOnly')}
            </label>
          </div>
        </ReportFilterBar>
      )}
      {settings.isLoading ? null : (
        <LedgerBalances
          params={{ asOf, nonZeroOnly, page, pageSize, ...(search ? { search } : {}) }}
          statementFrom={statementFrom}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false)}
          onPageSizeChange={(size) => update((next) => next.set('pageSize', String(size)))}
        />
      )}
    </div>
  );
}
