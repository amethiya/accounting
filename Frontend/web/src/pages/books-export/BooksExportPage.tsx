import { FolderOutput } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { ExportBooksForm } from '../../features/export-books/index.js';
import { ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useBookImportTranslation } from '../../shared/i18n/index.js';
import { Button, FadeIn, PageHeader } from '../../shared/ui/index.js';

/** `/export-books` (T-2104): the books as one file for Tally, or a workbook for BUSY, Miracle and Excel. */
export function BooksExportPage() {
  const { t } = useBookImportTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const canImport = usePermission('imports.view');
  return (
    <FadeIn className="flex flex-col gap-6">
      <PageHeader
        icon={FolderOutput}
        title={t('bookImport:export.title')}
        description={t('bookImport:export.description')}
        secondaryActions={
          canImport ? (
            <Button asChild variant="outline">
              <Link to="/import-books">{t('bookImport:export.importLink')}</Link>
            </Button>
          ) : null
        }
      />
      <ExportBooksForm
        from={range.dateFrom}
        to={range.dateTo}
        dates={<ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />}
      />
    </FadeIn>
  );
}
