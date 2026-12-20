import type { Gst2bUploadView } from '@books/shared';
import { History } from 'lucide-react';

import { useGst2bUploads } from '../../../entities/gst/index.js';
import { DiscardGstr2bAction } from '../../../features/discard-gstr2b-upload/index.js';
import { enumLabel, useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { ApiErrorState, Drawer, EmptyState, Skeleton, StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

export interface Gstr2bUploadHistoryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: string;
  periodLabel: string;
}

const STATUS_TONE: Record<Gst2bUploadView['status'], StatusChipTone> = { queued: 'info', processing: 'info', ready: 'success', failed: 'danger' };

/** Every upload of the month with its status, active flag and what superseded it (T-1913 D7). The file is the user's own, so it is not offered for download. */
export function Gstr2bUploadHistory({ open, onOpenChange, period, periodLabel }: Gstr2bUploadHistoryProps) {
  const { t } = useGstTranslation();
  const query = useGst2bUploads(open ? period : null);
  const items = query.data?.data ?? [];
  const byId = new Map(items.map((u) => [u.id, u]));

  return (
    <Drawer open={open} onOpenChange={onOpenChange} size="lg" title={t('gst:itc.history.title')} description={t('gst:itc.history.description', { period: periodLabel })}>
      {query.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:itc.history.what')} />
      ) : items.length === 0 ? (
        <EmptyState icon={History} variant="inline" title={t('gst:itc.history.empty')} description={t('gst:itc.history.emptyHint')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((upload) => {
            const successor = upload.supersededBy ? byId.get(upload.supersededBy) : undefined;
            const reactivates = items.some((u) => u.supersededBy === upload.id && u.discardedAt === null);
            return (
              <li key={upload.id} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text" title={upload.fileName}>
                      {upload.fileName}
                    </p>
                    <p className="text-xs text-text-muted">
                      {t('gst:itc.history.uploadedBy', { name: upload.uploadedBy.name })} · {formatDateTime(upload.uploadedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {upload.discardedAt ? (
                      <StatusChip tone="neutral">{t('gst:itc.history.discardedChip')}</StatusChip>
                    ) : (
                      <StatusChip tone={STATUS_TONE[upload.status]}>{enumLabel(t, 'gst2bUploadStatus', upload.status)}</StatusChip>
                    )}
                    {upload.isActive ? <StatusChip tone="primary">{t('gst:itc.history.active')}</StatusChip> : null}
                    {upload.supersededBy && !upload.discardedAt ? (
                      <StatusChip tone="warning" dot={false}>
                        {successor ? t('gst:itc.history.supersededBy', { name: successor.fileName }) : t('gst:itc.history.superseded')}
                      </StatusChip>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs tabular-nums text-text-muted">
                    {t('gst:itc.history.rows', { count: upload.rowCount, n: formatCount(upload.rowCount) })} ·{' '}
                    {t('gst:itc.history.suppliers', { count: upload.supplierCount, n: formatCount(upload.supplierCount) })}
                  </p>
                  {upload.status === 'failed' && upload.errorCode ? <p className="text-xs text-danger">{upload.errorCode}</p> : null}
                  <DiscardGstr2bAction upload={upload} reactivatesPrevious={reactivates} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Drawer>
  );
}
