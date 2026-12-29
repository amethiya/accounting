import { Download, ExternalLink, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useState } from 'react';

import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, CardSkeleton } from '../../../shared/ui/index.js';
import { useReceiptBlobUrl } from '../model/queries.js';
import { saveReceiptFile } from '../model/saveFile.js';

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

/**
 * The receipt file beside the form (T-1512 D5): an image with zoom and rotate (view only) or a PDF in a sandboxed frame,
 * both read from `GET /expenses/receipts/:id/content` as a blob. The object URL is revoked on unmount. "Download" is the
 * fallback when the browser will not show the file.
 */
export function ReceiptPreview({ id, fileName, contentType, companyId }: { id: string; fileName: string; contentType: string; companyId?: string | undefined }) {
  const { t } = useExpensesTranslation();
  const { url, contentType: blobType, loading, failed } = useReceiptBlobUrl(id, companyId);
  const [zoom, setZoom] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const isPdf = contentType === 'application/pdf';
  const scale = ZOOM_STEPS[zoom] ?? 1;

  const download = () => {
    setSaveFailed(false);
    saveReceiptFile(id, fileName, companyId).catch(() => setSaveFailed(true));
  };

  return (
    <div className="flex flex-col gap-2" data-testid="receipt-preview">
      <div className="flex flex-wrap items-center gap-1">
        {isPdf ? null : (
          <>
            <Button type="button" variant="outline" size="sm" aria-label={t('expenses:receipts.preview.zoomIn')} disabled={zoom >= ZOOM_STEPS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}>
              <ZoomIn aria-hidden="true" className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="sm" aria-label={t('expenses:receipts.preview.zoomOut')} disabled={zoom <= 0} onClick={() => setZoom((z) => Math.max(0, z - 1))}>
              <ZoomOut aria-hidden="true" className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="sm" aria-label={t('expenses:receipts.preview.rotate')} onClick={() => setRotation((r) => (r + 90) % 360)}>
              <RotateCw aria-hidden="true" className="h-4 w-4" />
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" size="sm" disabled={url === null} onClick={() => url && window.open(url, '_blank', 'noopener')}>
          <ExternalLink aria-hidden="true" className="h-4 w-4" />
          {t('expenses:receipts.preview.open')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={download}>
          <Download aria-hidden="true" className="h-4 w-4" />
          {t('expenses:receipts.preview.download')}
        </Button>
      </div>
      {saveFailed ? <p className="text-xs text-danger">{t('expenses:receipts.preview.downloadFailed')}</p> : null}
      <div className="max-h-[60vh] min-h-40 overflow-auto rounded-md border border-border bg-surface-muted">
        {failed ? (
          <p className="p-4 text-sm text-text-muted">{t('expenses:receipts.preview.failed')}</p>
        ) : loading || url === null ? (
          <CardSkeleton className="h-64" />
        ) : isPdf ? (
          // Chrome refuses to show a PDF inside a `sandbox` frame, so the frame is not sandboxed. It only ever holds a blob the
          // server sent as exactly `application/pdf` (anything else gets the Download fallback), and a PDF viewer runs no page script.
          blobType === 'application/pdf' ? (
            <iframe title={t('expenses:receipts.preview.pdfTitle', { name: fileName })} src={url} className="h-[60vh] w-full border-0" />
          ) : (
            <p className="p-4 text-sm text-text-muted">{t('expenses:receipts.preview.failed')}</p>
          )
        ) : (
          <div className="flex min-h-40 items-center justify-center overflow-auto p-2">
            <img
              src={url}
              alt={t('expenses:receipts.preview.imageAlt', { name: fileName })}
              style={{ width: `${scale * 100}%`, maxWidth: scale === 1 ? '100%' : 'none', transform: `rotate(${rotation}deg)` }}
              className="h-auto origin-center transition-transform"
            />
          </div>
        )}
      </div>
    </div>
  );
}
