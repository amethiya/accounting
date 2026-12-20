import { ChevronDown, Download, FileSpreadsheet, Printer } from 'lucide-react';
import { useState } from 'react';

import { formatGstPeriod, useGstr3b } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { htmlLang, translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, toast } from '../../../shared/ui/index.js';
import { useExportGstr3b } from '../model/useExportGstr3b.js';
import type { Gstr3bFileKind } from '../model/useExportGstr3b.js';

export interface ExportGstr3bMenuProps {
  period: string;
  size?: 'sm' | 'md' | undefined;
  variant?: 'primary' | 'outline' | undefined;
}

/**
 * Export for GSTR-3B (T-1914 D8): the Excel workbook (`gst.export`) and the branded PDF opened in a new tab (`gst.print`). Each
 * goes through a confirm dialog first (HANDOFF section 9.4). An item the user may not use is not offered (fail-closed).
 */
export function ExportGstr3bMenu({ period, size = 'md', variant = 'primary' }: ExportGstr3bMenuProps) {
  const { t, i18n } = useGstTranslation();
  const canExport = usePermission('gst.export');
  const canPrint = usePermission('gst.print');
  const [kind, setKind] = useState<Gstr3bFileKind | null>(null);
  const working = useGstr3b(canExport || canPrint ? period : null);
  const exporter = useExportGstr3b();

  if (!canExport && !canPrint) return null;
  const ready = working.data !== undefined;
  const errorCount = (working.data?.checks ?? []).filter((c) => c.severity === 'error').reduce((n, c) => n + c.count, 0);

  async function confirm() {
    if (kind === null) return;
    try {
      await exporter.mutateAsync({ period, kind });
      setKind(null);
      toast({ tone: 'success', title: t(kind === 'xlsx' ? 'gst:export.gstr3b.doneXlsx' : 'gst:export.gstr3b.donePdf') });
    } catch (error) {
      setKind(null);
      toast({ tone: 'danger', title: t('gst:export.failed'), description: translateApiError(error) });
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size={size} variant={variant} disabled={!ready} loading={exporter.isPending}>
            <Download aria-hidden="true" className="size-4" />
            {t('gst:export.button')}
            <ChevronDown aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {canExport ? (
            <DropdownMenuItem onSelect={() => setKind('xlsx')}>
              <FileSpreadsheet aria-hidden="true" className="size-4" />
              {t('gst:export.gstr3b.xlsx')}
            </DropdownMenuItem>
          ) : null}
          {canPrint ? (
            <DropdownMenuItem onSelect={() => setKind('pdf')}>
              <Printer aria-hidden="true" className="size-4" />
              {t('gst:export.gstr3b.pdf')}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={kind !== null}
        onOpenChange={(open) => {
          if (!open) setKind(null);
        }}
        title={kind ? t(kind === 'xlsx' ? 'gst:export.gstr3b.confirmXlsx' : 'gst:export.gstr3b.confirmPdf') : ''}
        description={t('gst:export.gstr3b.portalNote')}
        consequences={
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-text-muted">{t('gst:export.period')}</dt>
              <dd className="font-medium text-text">{formatGstPeriod(period, htmlLang(i18n.language))}</dd>
              <dt className="text-text-muted">{t('gst:export.gstin')}</dt>
              <dd className="font-medium tabular-nums text-text">{working.data?.company.gstin ?? ''}</dd>
              <dt className="text-text-muted">{t('gst:export.problems')}</dt>
              <dd className={errorCount > 0 ? 'font-medium tabular-nums text-warning' : 'font-medium tabular-nums text-text'}>{errorCount}</dd>
            </dl>
            {errorCount > 0 ? <p className="text-sm text-warning">{t('gst:gstr3b.problems', { count: errorCount })}</p> : null}
          </div>
        }
        confirmLabel={t(kind === 'pdf' ? 'gst:export.gstr3b.confirmPdfButton' : 'gst:export.confirm')}
        pending={exporter.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
