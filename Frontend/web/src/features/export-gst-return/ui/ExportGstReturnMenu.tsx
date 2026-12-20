import { ChevronDown, Download, FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';

import { ExportGstr3bMenu } from './ExportGstr3bMenu.js';
import { useGstReadiness, useGstr1Summary } from '../../../entities/gst/index.js';
import { formatGstPeriod } from '../../../entities/gst/index.js';
import type { Gstr1ExportFormatValue } from '../../../shared/api/gst.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { htmlLang, translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toast,
} from '../../../shared/ui/index.js';
import { useExportGstr1 } from '../model/useExportGstReturn.js';

export interface ExportGstReturnMenuProps {
  /** GSTR-1 offers the offline-tool files and the working paper; GSTR-3B (T-1914 D8) the Excel workbook and the print PDF. */
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'outline';
  /** Limit the menu to some formats; with exactly one, the button opens its confirm dialog directly (the HSN page offers the working paper only). */
  formats?: readonly Gstr1ExportFormatValue[];
}

const FORMATS: { value: Gstr1ExportFormatValue; icon: typeof FileJson }[] = [
  { value: 'json', icon: FileJson },
  { value: 'offline_xlsx', icon: FileSpreadsheet },
  { value: 'working_xlsx', icon: FileText },
];

/**
 * The Export menu (T-1912 D5): offline-tool JSON, offline-tool Excel, working paper. Choosing one opens a confirm dialog
 * showing what will be exported and how many problems remain; the file is requested only after Confirm. Hidden without
 * `gst.export` (fail-closed); the server decides on every call.
 */
export function ExportGstReturnMenu(props: ExportGstReturnMenuProps) {
  return props.returnType === 'gstr3b' ? <ExportGstr3bMenu period={props.period} size={props.size} variant={props.variant} /> : <ExportGstr1Menu {...props} />;
}

function ExportGstr1Menu({ returnType, period, size = 'md', variant = 'primary', formats }: ExportGstReturnMenuProps) {
  const { t, i18n } = useGstTranslation();
  const canExport = usePermission('gst.export');
  const [format, setFormat] = useState<Gstr1ExportFormatValue | null>(null);
  const summary = useGstr1Summary(period, canExport);
  const readiness = useGstReadiness(canExport ? period : null);
  const exporter = useExportGstr1();

  if (!canExport || returnType !== 'gstr1') return null;
  const offered = FORMATS.filter((f) => !formats || formats.includes(f.value));
  const single = offered.length === 1 ? offered[0] : undefined;

  const errorCount = (readiness.data?.checks ?? []).filter((c) => c.severity === 'error').reduce((n, c) => n + c.count, 0);
  const documents = summary.data?.sections.find((s) => s.section === 'docs')?.documentCount ?? 0;
  const ready = summary.data !== undefined && readiness.data !== undefined;

  async function confirm() {
    if (format === null) return;
    try {
      const result = await exporter.mutateAsync({ period, format });
      setFormat(null);
      if (result.readinessErrors > 0) {
        toast({ tone: 'warning', title: t('gst:export.doneWithProblems', { count: result.readinessErrors }) });
      } else {
        toast({ tone: 'success', title: t('gst:export.done') });
      }
    } catch (error) {
      setFormat(null);
      toast({ tone: 'danger', title: t('gst:export.failed'), description: translateApiError(error) });
    }
  }

  return (
    <>
      {single ? (
        <Button size={size} variant={variant} disabled={!ready} loading={exporter.isPending} onClick={() => setFormat(single.value)}>
          <Download aria-hidden="true" className="size-4" />
          {t('gst:export.button')}
        </Button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size={size} variant={variant} disabled={!ready} loading={exporter.isPending}>
              <Download aria-hidden="true" className="size-4" />
              {t('gst:export.button')}
              <ChevronDown aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {offered.map(({ value, icon: Icon }) => (
              <DropdownMenuItem key={value} onSelect={() => setFormat(value)}>
                <Icon aria-hidden="true" className="size-4" />
                {t(`gst:export.format.${value}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <ConfirmDialog
        open={format !== null}
        onOpenChange={(open) => {
          if (!open) setFormat(null);
        }}
        title={format ? t(`gst:export.confirmTitle.${format}`) : ''}
        description={t('gst:export.portalNote')}
        consequences={
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-text-muted">{t('gst:export.period')}</dt>
              <dd className="font-medium text-text">{formatGstPeriod(period, htmlLang(i18n.language))}</dd>
              <dt className="text-text-muted">{t('gst:export.gstin')}</dt>
              <dd className="font-medium tabular-nums text-text">{summary.data?.company.gstin ?? ''}</dd>
              <dt className="text-text-muted">{t('gst:export.documents')}</dt>
              <dd className="font-medium tabular-nums text-text">{documents}</dd>
              <dt className="text-text-muted">{t('gst:export.problems')}</dt>
              <dd className={errorCount > 0 ? 'font-medium tabular-nums text-warning' : 'font-medium tabular-nums text-text'}>
                {errorCount}
              </dd>
            </dl>
            {errorCount > 0 ? <p className="text-sm text-warning">{t('gst:export.problemsWarning', { count: errorCount })}</p> : null}
          </div>
        }
        confirmLabel={t('gst:export.confirm')}
        pending={exporter.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
