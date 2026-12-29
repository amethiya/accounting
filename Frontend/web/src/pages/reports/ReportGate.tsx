import type { ReportKey } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useReportCatalog, useReportCatalogItem } from '../../entities/report/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { EmptyState, ReportErrorState, TableSkeleton } from '../../shared/ui/index.js';
import { OwnReportPageContext } from '../../widgets/report-viewer/index.js';

/**
 * Wraps a report page (T-1722 D1): the route already needs `reports.view`; this also needs the report to be in
 * the catalogue the server returned for this user. While the catalogue loads nothing of the report shows, and
 * an absent entry is the no-access state (fail closed).
 */
export function ReportGate({ reportKey, children }: { reportKey: ReportKey; children: ReactNode }) {
  const { t } = useAppTranslation('reports');
  const catalog = useReportCatalog();
  const item = useReportCatalogItem(reportKey);

  const back = (
    <Link
      to="/reports"
      className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {t('viewer.backToReports')}
    </Link>
  );

  let body: ReactNode;
  if (catalog.error) body = <ReportErrorState error={catalog.error} onRetry={() => void catalog.refetch()} what={t('centre.what')} />;
  else if (catalog.isLoading) body = <TableSkeleton rows={6} columns={4} />;
  else if (!item) body = <EmptyState title={t('viewer.noAccess.title')} description={t('viewer.noAccess.body')} />;
  else body = <OwnReportPageContext.Provider value>{children}</OwnReportPageContext.Provider>;

  return (
    <div className="flex flex-col gap-3">
      {item || catalog.isLoading ? null : back}
      {body}
    </div>
  );
}
