import type { PracticeClientSummaryRow } from '@books/shared';
import { useState } from 'react';

import { ExportBooksForm } from '../../features/export-books/index.js';
import { ReportRangePicker, presetRange } from '../../features/pick-report-range/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../../shared/ui/index.js';

export type ExportClient = Pick<PracticeClientSummaryRow, 'company' | 'financialYearStartMonth'>;

/**
 * One client's books as a file, without leaving the firm's screen (T-2623). It is the client's own export: the same rights,
 * the same file and the same line in the client's audit log.
 */
export function ClientBooksExportSheet({ client, onClose }: { client: ExportClient | null; onClose: () => void }) {
  const { t } = useAppTranslation('clientOverview');
  return (
    <Sheet open={client !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{t('export.title')}</SheetTitle>
          <SheetDescription>{client?.company.name ?? ''}</SheetDescription>
        </SheetHeader>
        <SheetBody>{client ? <ExportBody key={client.company.id} client={client} /> : null}</SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function ExportBody({ client }: { client: ExportClient }) {
  const today = todayIso();
  const [range, setRange] = useState(() => presetRange('thisFy', today, client.financialYearStartMonth));
  return (
    <ExportBooksForm
      companyId={client.company.id}
      from={range.dateFrom}
      to={range.dateTo}
      dates={<ReportRangePicker range={range} onChange={setRange} today={today} startMonth={client.financialYearStartMonth} />}
    />
  );
}
