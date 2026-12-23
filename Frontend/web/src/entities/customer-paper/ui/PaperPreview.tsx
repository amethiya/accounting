import { FileSpreadsheet } from 'lucide-react';

import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, EmptyState, Skeleton, cn } from '../../../shared/ui/index.js';
import type { PaperItem } from '../model/papers.js';
import type { PaperFile } from '../model/usePaperFile.js';

/** A photo or PDF shown in place. A spreadsheet cannot be shown by the browser, so it says so. */
export function PaperPreview({ paper, file, className }: { paper: Pick<PaperItem, 'fileName' | 'contentType'>; file: PaperFile; className?: string }) {
  const { t } = useAppTranslation('portal');
  if (file.state === 'loading') return <Skeleton className={cn('w-full', className)} />;
  if (file.state === 'failed') return <Alert tone="danger" title={translateApiError(file.error)} />;
  if (paper.contentType.startsWith('image/')) {
    return (
      <div className={cn('flex items-start justify-center overflow-auto rounded-md border border-border bg-surface-muted', className)}>
        <img src={file.url} alt={paper.fileName} className="max-w-full" />
      </div>
    );
  }
  if (paper.contentType === 'application/pdf') return <iframe src={file.url} title={paper.fileName} className={cn('w-full rounded-md border border-border bg-surface-muted', className)} />;
  return (
    <div className={cn('flex items-center justify-center rounded-md border border-border bg-surface-muted', className)}>
      <EmptyState icon={FileSpreadsheet} title={t('viewer.noPreview')} description={t('viewer.noPreviewHint')} />
    </div>
  );
}
