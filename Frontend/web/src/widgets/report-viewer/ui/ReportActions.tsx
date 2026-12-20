import type { ReportKey } from '@books/shared';

import { ExportReportButton } from '../../../features/export-report/index.js';
import type { ReportFilterSummaryLine } from '../../../features/export-report/index.js';
import { PrintReportButton } from '../../../features/print-report/index.js';
import { ToggleReportFavourite } from '../../../features/toggle-report-favourite/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';

export interface ReportActionsProps {
  reportKey: ReportKey;
  /** Current page parameters, exactly what the report is showing (no page number). */
  params: Record<string, unknown>;
  /** Read-only lines for the export dialog (period, view, filters), already formatted. */
  summary: readonly ReportFilterSummaryLine[];
}

/**
 * Favourite, Export and Print for one report (T-1721 D4/D8). Each button renders only when the report
 * catalogue says this user may use it, so a role without `reports.export` never sees Export.
 */
export function ReportActions({ reportKey, params, summary }: ReportActionsProps) {
  const { t } = useAppTranslation('reports');
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('viewer.actions')}>
      <ToggleReportFavourite reportKey={reportKey} variant="button" />
      <ExportReportButton reportKey={reportKey} title={t(`items.${reportKey}.title`)} params={params} summary={summary} />
      <PrintReportButton reportKey={reportKey} params={params} />
    </div>
  );
}
