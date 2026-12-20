import type { ClientRequestFileView } from '@books/shared';
import { Download, Eye, FileSpreadsheet, FileText, Image as ImageIcon, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { fetchClientRequestFile } from '../../../shared/api/client-requests.js';
import { translateApiError, useRequestsTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { splitFileSize } from '../../../shared/lib/file-size.js';
import { toast } from '../../../shared/ui/index.js';

const VIEWABLE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const ACTION =
  'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

function Icon({ contentType }: { contentType: string }) {
  if (contentType.startsWith('image/')) return <ImageIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
  if (contentType.includes('sheet') || contentType.includes('excel') || contentType === 'text/csv') {
    return <FileSpreadsheet aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
  }
  return <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
}

export interface RequestFileChipProps {
  requestId: string;
  file: ClientRequestFileView;
  companyId?: string | undefined;
  /** Set when the viewer may remove this file now (uploader, open request, inside the window). */
  onRemove?: (() => void) | undefined;
}

/**
 * One attached file (T-1811 D5): icon by type, name, size, Download, and View for a PDF or image. The bytes come through
 * the authenticated fetch (a plain link cannot send the headers). A removed file stays as a struck-through marker.
 */
export function RequestFileChip({ requestId, file, companyId, onRemove }: RequestFileChipProps) {
  const { t } = useRequestsTranslation();
  const [busy, setBusy] = useState<'view' | 'download' | null>(null);
  const size = splitFileSize(file.sizeBytes);
  const sizeText = t(`requests:file.size.${size.unit}`, { value: size.value });

  if (file.removed) {
    return (
      <li className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-md border border-dashed border-border px-2.5 py-1.5 text-sm text-text-muted">
        <Icon contentType={file.contentType} />
        <span className="min-w-0 max-w-[14rem] truncate line-through">{file.fileName}</span>
        <span className="text-xs">{t('requests:file.removedBy', { name: file.uploadedBy.name })}</span>
      </li>
    );
  }

  async function download() {
    setBusy('download');
    try {
      const result = await fetchClientRequestFile(requestId, file.id, { ...(companyId ? { companyId } : {}) });
      saveBlob(result.blob, result.contentDisposition, file.fileName);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      setBusy(null);
    }
  }

  async function view() {
    setBusy('view');
    // Opened first, inside the click, so a popup blocker allows it; pointed at the file once the bytes arrive.
    const tab = window.open('', '_blank');
    try {
      const result = await fetchClientRequestFile(requestId, file.id, { inline: true, ...(companyId ? { companyId } : {}) });
      const url = URL.createObjectURL(result.blob);
      if (tab) tab.location.href = url;
      else window.open(url, '_blank');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm" data-testid="request-file">
      <Icon contentType={file.contentType} />
      <span className="min-w-0 max-w-[14rem] truncate font-medium text-text" title={file.fileName}>
        {file.fileName}
      </span>
      <span className="shrink-0 text-xs tabular-nums text-text-muted">{sizeText}</span>
      {VIEWABLE.has(file.contentType) ? (
        <button type="button" className={ACTION} disabled={busy !== null} onClick={() => void view()} aria-label={t('requests:file.viewNamed', { name: file.fileName })}>
          <Eye aria-hidden="true" className="h-3.5 w-3.5" />
          {t('requests:file.view')}
        </button>
      ) : null}
      <button type="button" className={ACTION} disabled={busy !== null} onClick={() => void download()} aria-label={t('requests:file.downloadNamed', { name: file.fileName })}>
        <Download aria-hidden="true" className="h-3.5 w-3.5" />
        {t('requests:file.download')}
      </button>
      {onRemove ? (
        <button type="button" className={`${ACTION} text-danger`} onClick={onRemove} aria-label={t('requests:file.removeNamed', { name: file.fileName })}>
          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          {t('requests:file.remove')}
        </button>
      ) : null}
    </li>
  );
}
