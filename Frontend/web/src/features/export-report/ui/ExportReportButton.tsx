import type { ReportExportFormat, ReportKey } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';

import { reportIsStock, useReportCatalogItem } from '../../../entities/report/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { exportReport } from '../../../shared/api/reports.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { readReportExportFormat, writeReportExportFormat } from '../../../shared/lib/report-export-pref.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FormField,
  SegmentedControl,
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
  const [format, setFormat] = useState<ReportExportFormat>(() => readReportExportFormat(userId));

  const mutation = useMutation({
    mutationFn: () => exportReport(reportKey, reportIsStock(reportKey), format, params),
    onSuccess: ({ blob, contentDisposition }) => {
      saveBlob(blob, contentDisposition, `${reportKey}.${format}`);
      toast({ tone: 'success', title: t('export.toast.success') });
      onClose();
    },
  });

  const error = mutation.error;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate();
      }}
    >
      {error ? (
        <Alert
          tone="danger"
          title={t('export.error.title')}
          description={error instanceof ApiError ? translateApiError(error) : t('export.error.generic')}
        />
      ) : null}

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

      <FormField label={t('export.format.label')}>
        <SegmentedControl
          aria-label={t('export.format.label')}
          options={[
            { value: 'xlsx', label: t('export.format.xlsx') },
            { value: 'pdf', label: t('export.format.pdf') },
          ]}
          value={format}
          onValueChange={(next) => {
            const value = next as ReportExportFormat;
            setFormat(value);
            writeReportExportFormat(userId, value);
          }}
        />
      </FormField>

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
          {t('export.cancel')}
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {format === 'pdf' ? <FileText aria-hidden="true" className="h-4 w-4" /> : <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />}
          {mutation.isPending ? t('export.downloading') : t('export.download')}
        </Button>
      </DialogFooter>
    </form>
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
