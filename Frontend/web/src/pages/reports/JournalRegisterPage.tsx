import { ReportGate } from './ReportGate.js';
import { useReportUrl } from './useReportUrl.js';
import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useJournalRegister } from '../../entities/report/index.js';
import { MANUAL_TYPES } from '../../entities/voucher/index.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { enumLabel, useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Checkbox, Label, Select, Skeleton } from '../../shared/ui/index.js';
import { JournalRegister } from '../../widgets/journal-register/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const TYPES = [...MANUAL_TYPES, 'sales', 'purchase'] as const;
type RegisterType = (typeof TYPES)[number];

/** `/reports/journal-register` (T-1722 D3): vouchers of one type (Journal by default) with their lines. */
export function JournalRegisterPage() {
  return (
    <ReportGate reportKey="journal_register">
      <JournalRegisterBody />
    </ReportGate>
  );
}

function JournalRegisterBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisMonth', startMonth);
  const { params, update, flag, setFlag, page, pageSize } = useReportUrl();
  const requested = params.get('type');
  const type: RegisterType = (TYPES as readonly string[]).includes(requested ?? '') ? (requested as RegisterType) : 'journal';
  const includeVoided = flag('includeVoided');
  const query = useJournalRegister({ ...range, type, includeVoided, page, pageSize });

  return (
    <ReportViewer
      reportKey="journal_register"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={{ ...range, type, includeVoided }}
      summary={[
        { label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
        { label: t('export.summary.voucherType'), value: enumLabel(ta, 'voucherType', type) },
        { label: t('export.summary.includeVoided'), value: includeVoided ? t('export.summary.yes') : t('export.summary.no') },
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
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <Label>{t('journalRegister.filter.type')}</Label>
                <Select
                  aria-label={t('journalRegister.filter.type')}
                  options={TYPES.map((v) => ({ value: v, label: enumLabel(ta, 'voucherType', v) }))}
                  value={type}
                  onValueChange={(v) => update((next) => (v === 'journal' ? next.delete('type') : next.set('type', v)))}
                  className="h-9 w-44 text-sm"
                />
              </div>
              <label className="flex h-9 items-center gap-2 text-sm">
                <Checkbox checked={includeVoided} onChange={(e) => setFlag('includeVoided', e.target.checked)} />
                {t('journalRegister.includeVoided')}
              </label>
            </div>
          </ReportFilterBar>
        )
      }
    >
      {query.data ? (
        <JournalRegister
          data={query.data}
          dateFrom={range.dateFrom}
          dateTo={range.dateTo}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false)}
          onPageSizeChange={(size) => update((next) => next.set('pageSize', String(size)))}
        />
      ) : null}
    </ReportViewer>
  );
}
