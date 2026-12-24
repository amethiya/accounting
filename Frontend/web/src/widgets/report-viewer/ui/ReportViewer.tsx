import type { ReportKey, ReportWarning } from '@books/shared';
import { Building2 } from 'lucide-react';
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

import { ReportActions } from './ReportActions.js';
import { useCompanyProfile } from '../../../entities/company/index.js';
import type { ReportFilterSummaryLine } from '../../../features/export-report/index.js';
import { ReportHeader } from '../../../features/pick-report-range/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Alert, PageHeader, ReportErrorState, TableSkeleton } from '../../../shared/ui/index.js';

/** True where the report is the whole page and draws the title band itself; false inside a section, whose layout has it. */
export const OwnReportPageContext = createContext(false);

export interface ReportViewerProps {
  reportKey: ReportKey;
  /** The period or as-of chip and any other facts under the title. */
  subtitle?: ReactNode;
  /** Parameters Export and Print send (what the report is showing right now). */
  params: Record<string, unknown>;
  /** Read-only lines for the export dialog. */
  summary: readonly ReportFilterSummaryLine[];
  /** The filter strip (`ReportFilterBar` or the page's own). */
  filters?: ReactNode;
  /** `meta.warnings` of the response. */
  warnings?: readonly ReportWarning[] | undefined;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  children?: ReactNode;
}

/**
 * The one frame every report page sits in (T-1721 D4): header (title, period, company), a filters slot, the
 * actions area (Favourite, Export, Print: each only when the catalogue allows it), warning banners, a loading
 * skeleton, the shared error state and the body. Title and description come from `reports:items.<key>.*`.
 */
export function ReportViewer({ reportKey, subtitle, params, summary, filters, warnings, isLoading, error, onRetry, children }: ReportViewerProps) {
  const { t } = useAppTranslation('reports');
  const ownPage = useContext(OwnReportPageContext);
  const companyId = useSessionStore((state) => state.activeCompanyId);
  const profile = useCompanyProfile(companyId);
  const companyName = profile.data?.name;
  const title = t(`items.${reportKey}.title`);

  const actions = <ReportActions reportKey={reportKey} params={params} summary={summary} />;
  const facts = (
    <>
      {subtitle}
      {companyName ? (
        <span className="inline-flex items-center gap-1 text-sm text-text-muted">
          <Building2 aria-hidden="true" className="h-4 w-4" />
          {companyName}
        </span>
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {ownPage ? (
        <PageHeader title={title} description={t(`items.${reportKey}.description`)} secondaryActions={actions} meta={facts} />
      ) : (
        <ReportHeader meta={facts} actions={actions} />
      )}
      {filters}
      {warnings?.map((w) => (
        <Alert key={w.code} tone="warning" title={t(`warnings.${w.code}` as 'warnings.REPORTS_ROWS_TRUNCATED', { defaultValue: w.code, ...(w.params ?? {}) })} />
      ))}
      {error ? (
        <ReportErrorState error={error} onRetry={onRetry ?? (() => undefined)} what={title.toLowerCase()} />
      ) : isLoading ? (
        <TableSkeleton rows={8} columns={5} />
      ) : (
        children
      )}
    </div>
  );
}
