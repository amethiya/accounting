import type { ReportKey, ReportWarning } from '@books/shared';
import type { ReactNode } from 'react';

import type { RegisterRange } from './useRegisterRange.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker } from '../../features/pick-report-range/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Skeleton } from '../../shared/ui/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

export interface RegisterFrameProps {
  reportKey: ReportKey;
  reg: RegisterRange;
  query: { isLoading: boolean; error: unknown; refetch: () => unknown; data?: { meta: { warnings?: readonly ReportWarning[] | undefined } } | undefined };
  /** What Export and Print send: the range and the page's own filters, never the page number. */
  exportParams: Record<string, unknown>;
  /** Extra read-only lines for the export dialog (the period line is added here). */
  summary: readonly { label: string; value: string }[];
  /** The page's own filter controls, laid out after the range picker. */
  filters?: ReactNode;
  children: ReactNode;
}

/**
 * The frame every register page sits in (T-1723 D2/D3/D7): report header with Favourite, Export and
 * Print, the filter bar (range picker enforcing the 366-day limit, then the page's filters; a "Filters" sheet on a
 * phone), a clear message when a link carries a longer range, and the loading and error states.
 */
export function RegisterFrame({ reportKey, reg, query, exportParams, summary, filters, children }: RegisterFrameProps) {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const { range } = reg;
  const rangeProblem = reg.tooLong ? t('registers.rangeTooLong', { days: reg.maxDays }) : reg.reversed ? t('registers.rangeReversed') : null;

  return (
    <ReportViewer
        reportKey={reportKey}
        subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
        params={exportParams}
        summary={[{ label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` }, ...summary]}
        warnings={query.data?.meta.warnings}
        isLoading={reg.settings.isLoading || (reg.enabled && query.isLoading)}
        error={rangeProblem ? undefined : (query.error ?? reg.settings.error)}
        onRetry={() => void query.refetch()}
        filters={
          reg.settings.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
              <ReportRangePicker
                range={range}
                onChange={reg.setRange}
                today={reg.today}
                startMonth={reg.startMonth}
                maxDays={reg.maxDays}
                tooLongMessage={t('registers.rangeTooLong', { days: reg.maxDays })}
              />
              <div className="flex flex-wrap items-end gap-3">{filters}</div>
            </ReportFilterBar>
          )
        }
      >
        {rangeProblem ? <Alert tone="warning" title={rangeProblem} /> : children}
      </ReportViewer>
  );
}
