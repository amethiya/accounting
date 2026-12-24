import type { ReportExportFormat, ReportKey } from '@books/shared';
import { Download } from 'lucide-react';
import { useState } from 'react';

import { reportIsStock, useReportCatalogItem } from '../../../entities/report/index.js';
import { exportReport } from '../../../shared/api/reports.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { readReportExportFormat, writeReportExportFormat } from '../../../shared/lib/report-export-pref.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Form,
  asTyped,
  toast,
} from '../../../shared/ui/index.js';

export interface ReportFilterSummaryLine {
  label: string;
  value: string;
}

export interface ExportReportButtonProps {
  reportKey: ReportKey;
  /** The report's already-translated name, shown in the dialog. */
  title: string;
  /** The page's current parameters, sent as-is (never the page number: an export is the whole report). */
  params: Record<string, unknown>;
  /** A read-only summary of those parameters (period, view, filters), already formatted. */
  summary: readonly ReportFilterSummaryLine[];
}

function Body({ reportKey, title, params, summary, onClose }: ExportReportButtonProps & { onClose: () => void }) {
  const { t } = useAppTranslation('reports');
  const userId = useSessionStore((state) => state.user?.id ?? null);

  async function download({ format }: { format: ReportExportFormat }) {
    writeReportExportFormat(userId, format);
    const { blob, contentDisposition } = await exportReport(reportKey, reportIsStock(reportKey), format, params);
    saveBlob(blob, contentDisposition, `${reportKey}.${format}`);
    toast({ tone: 'success', title: t('export.toast.success') });
    onClose();
  }

  return (
    <Form
      columns={1}
      initialValues={{ format: readReportExportFormat(userId) }}
      toBody={asTyped}
      onSubmit={download}
      notice={
        <div className="rounded-md border border-border bg-surface-muted p-3">
          <p className="text-sm font-semibold text-text">{title}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {summary.map((line) => (
              <div key={line.label} className="contents">
                <dt className="text-text-muted">{line.label}</dt>
                <dd className="text-text tabular-nums">{line.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      }
      fields={[
        {
          name: 'format',
          type: 'segmented',
          label: t('export.format.label'),
          options: [
            { value: 'xlsx', label: t('export.format.xlsx') },
            { value: 'pdf', label: t('export.format.pdf') },
          ],
        },
      ]}
      actions={({ busy }) => (
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {t('export.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {busy ? t('export.downloading') : t('export.download')}
          </Button>
        </DialogFooter>
      )}
    />
  );
}

/**
 * The Export button and its confirmation dialog (T-1721 D5). Shown only when the catalogue says the user
 * `canExport` this report. Opening the dialog sends nothing; only its Download button calls the API, with
 * `confirmed: true` (HANDOFF 9.4). The server stays the authority.
 */
export function ExportReportButton(props: ExportReportButtonProps) {
  const { t } = useAppTranslation('reports');
  const item = useReportCatalogItem(props.reportKey);
  const [open, setOpen] = useState(false);
  if (!item?.canExport) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary">
          <Download aria-hidden="true" className="h-4 w-4" />
          {t('export.open')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('export.dialog.title')}</DialogTitle>
          <DialogDescription>{t('export.dialog.description')}</DialogDescription>
        </DialogHeader>
        <Body {...props} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
