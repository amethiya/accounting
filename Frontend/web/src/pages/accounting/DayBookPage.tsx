import { useSearchParams } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { MANUAL_TYPES } from '../../entities/voucher/index.js';
import { ReportFilterBar, ReportHeader, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { enumLabel, useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Checkbox, Label, ReportErrorState, Select, Skeleton } from '../../shared/ui/index.js';
import { DayBook } from '../../widgets/day-book/index.js';
import { ReportActions } from '../../widgets/report-viewer/index.js';

const ALL = 'all';
const TYPES = [...MANUAL_TYPES, 'sales', 'purchase'] as const;

/** `/accounting/day-book` (T-0806): every voucher in a range with its lines; state is in the URL. */
export function DayBookPage() {
  const { t } = useAccountingTranslation();
  const { t: tr } = useAppTranslation('reports');
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisMonth', startMonth);
  const [params, setParams] = useSearchParams();

  const requestedType = params.get('type');
  const type = (TYPES as readonly string[]).includes(requestedType ?? '') ? (requestedType as (typeof TYPES)[number]) : undefined;
  const includeVoided = params.get('includeVoided') === 'true';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = Math.max(1, Number.parseInt(params.get('pageSize') ?? '50', 10) || 50);

  function update(mutate: (next: URLSearchParams) => void, resetPage = true) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      mutate(next);
      if (resetPage) next.delete('page');
      return next;
    });
  }

  if (settings.error) {
    return <ReportErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('accounting:dayBook.what')} />;
  }

  const typeOptions = [
    { value: ALL, label: t('accounting:list.filter.allTypes') },
    ...TYPES.map((v) => ({ value: v, label: enumLabel(t, 'voucherType', v) })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <ReportHeader
        title={t('accounting:dayBook.title')}
        description={t('accounting:dayBook.description')}
        meta={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
        actions={
          <ReportActions
            reportKey="day_book"
            params={{ dateFrom: range.dateFrom, dateTo: range.dateTo, ...(type ? { type } : {}), includeVoided }}
            summary={[
              { label: tr('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
              { label: tr('export.summary.voucherType'), value: type ? enumLabel(t, 'voucherType', type) : tr('export.summary.allTypes') },
              { label: tr('export.summary.includeVoided'), value: includeVoided ? tr('export.summary.yes') : tr('export.summary.no') },
            ]}
          />
        }
      />
      {settings.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ReportFilterBar summary={t('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
          <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label>{t('accounting:list.filter.type')}</Label>
              <Select
                aria-label={t('accounting:list.filter.type')}
                options={typeOptions}
                value={type ?? ALL}
                onValueChange={(v) => update((next) => (v === ALL ? next.delete('type') : next.set('type', v)))}
                className="h-9 w-44 text-sm"
              />
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <Checkbox
                checked={includeVoided}
                onChange={(e) => update((next) => (e.target.checked ? next.set('includeVoided', 'true') : next.delete('includeVoided')))}
              />
              {t('accounting:dayBook.showVoided')}
            </label>
          </div>
        </ReportFilterBar>
      )}
      {settings.isLoading ? null : (
        <DayBook
          params={{ dateFrom: range.dateFrom, dateTo: range.dateTo, ...(type ? { type } : {}), includeVoided, page, pageSize }}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false)}
          onPageSizeChange={(size) => update((next) => next.set('pageSize', String(size)))}
        />
      )}
    </div>
  );
}
