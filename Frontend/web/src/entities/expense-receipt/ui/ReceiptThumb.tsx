import { FileImage, FileText } from 'lucide-react';

import { useReceiptBlobUrl } from '../model/queries.js';

/**
 * The thumbnail of a receipt card (T-4009 D3): the image itself for a picture, a file-type icon for a PDF (or while the
 * picture loads, or if it cannot be read). Decorative: the card carries the file name as text.
 */
export function ReceiptThumb({ id, fileName, contentType }: { id: string; fileName: string; contentType: string }) {
  const isPdf = contentType === 'application/pdf';
  const { url, failed } = useReceiptBlobUrl(isPdf ? null : id);
  if (url && !failed) {
    return <img src={url} alt="" aria-hidden="true" loading="lazy" className="h-full w-full object-cover" data-testid="receipt-thumb-image" />;
  }
  const Icon = isPdf ? FileText : FileImage;
  return (
    <span className="flex h-full w-full items-center justify-center bg-surface-muted text-text-subtle" title={fileName} data-testid="receipt-thumb-icon">
      <Icon aria-hidden="true" className="h-10 w-10" />
    </span>
  );
}
