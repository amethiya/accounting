import type { AuditFilters } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';

import { exportAudit } from '../../../shared/api/audit.js';
import { ApiError } from '../../../shared/api/client.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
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

export interface AuditFilterSummaryLine {
  label: string;
  value: string;
}

export interface ExportAuditLogButtonProps {
  /** The page's active filters, sent as-is (never the page number: an export is the whole filtered list). */
  filters: AuditFilters;
  /** The same filters, already formatted for people. */
  summary: readonly AuditFilterSummaryLine[];
}

type ExportFormat = 'csv' | 'xlsx';

function Body({ filters, summary, onClose }: ExportAuditLogButtonProps & { onClose: () => void }) {
  const { t } = useAppTranslation('audit');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const mutation = useMutation({
    mutationFn: () => exportAudit({ format, filters }),
    onSuccess: ({ blob, contentDisposition }) => {
      saveBlob(blob, contentDisposition, `audit-log.${format}`);
      toast({ tone: 'success', title: t('export.toast') });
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
          title={t('export.error')}
          description={error instanceof ApiError ? translateApiError(error) : t('export.errorHint')}
        />
      ) : null}

      <div className="rounded-md border border-border bg-surface-muted p-3">
        <p className="text-sm font-semibold text-text">{t('export.filtersHeading')}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {summary.map((line) => (
            <div key={line.label} className="contents">
              <dt className="text-text-muted">{line.label}</dt>
              <dd className="break-words text-text">{line.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <FormField label={t('export.format')}>
        <SegmentedControl
          aria-label={t('export.format')}
          options={[
            { value: 'xlsx', label: t('export.xlsx') },
            { value: 'csv', label: t('export.csv') },
          ]}
          value={format}
          onValueChange={(next) => setFormat(next as ExportFormat)}
        />
      </FormField>

      <p className="text-sm text-text-muted">{t('export.recorded')}</p>

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
          {t('export.cancel')}
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {format === 'csv' ? <FileText aria-hidden="true" className="h-4 w-4" /> : <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />}
          {mutation.isPending ? t('export.downloading') : t('export.download')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * The Export button and its confirmation dialog (D5). Hidden without `audit.export` (fail closed). Opening the
 * dialog sends nothing; only its Download button calls the API, with `confirmed: true` (HANDOFF 9.4). The server stays the authority.
 */
export function ExportAuditLogButton(props: ExportAuditLogButtonProps) {
  const { t } = useAppTranslation('audit');
  const canExport = usePermission('audit.export');
  const [open, setOpen] = useState(false);
  if (!canExport) return null;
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
          <DialogTitle>{t('export.title')}</DialogTitle>
          <DialogDescription>{t('export.description')}</DialogDescription>
        </DialogHeader>
        <Body {...props} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
