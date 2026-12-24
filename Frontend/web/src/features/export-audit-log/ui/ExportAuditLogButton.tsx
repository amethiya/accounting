import type { AuditFilters } from '@books/shared';
import { Download } from 'lucide-react';
import { useState } from 'react';

import { exportAudit } from '../../../shared/api/audit.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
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

  async function download({ format }: { format: ExportFormat }) {
    const { blob, contentDisposition } = await exportAudit({ format, filters });
    saveBlob(blob, contentDisposition, `audit-log.${format}`);
    toast({ tone: 'success', title: t('export.toast') });
    onClose();
  }

  return (
    <Form
      columns={1}
      initialValues={{ format: 'xlsx' as ExportFormat }}
      toBody={asTyped}
      onSubmit={download}
      notice={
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
      }
      fields={[
        {
          name: 'format',
          type: 'segmented',
          label: t('export.format'),
          options: [
            { value: 'xlsx', label: t('export.xlsx') },
            { value: 'csv', label: t('export.csv') },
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
    >
      {() => <p className="text-sm text-text-muted">{t('export.recorded')}</p>}
    </Form>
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
