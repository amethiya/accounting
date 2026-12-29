import type { AuditEntryView } from '@books/shared';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import {
  AuditDiffTable,
  formatAuditTime,
  useAuditDetail,
  useAuditHistory,
  useAuditLabels,
} from '../../../entities/audit-entry/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, CardSkeleton, Drawer, Skeleton } from '../../../shared/ui/index.js';

export interface RecordHistoryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The audit record type, e.g. `sales_document`. */
  entityType: string;
  entityId: string;
  /** The page has a review panel: say that review-time edits live there (D3). */
  hasReviewPanel?: boolean;
}

function HistoryItem({ entry }: { entry: AuditEntryView }) {
  const { t, i18n } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const [expanded, setExpanded] = useState(false);
  const detail = useAuditDetail(expanded ? entry.id : null);
  const who = entry.actor ? (entry.actor.name ?? entry.actor.email ?? t('system')) : t('system');
  const panelId = `history-${entry.id}`;

  return (
    <li className="relative flex flex-col gap-2 border-l-2 border-border pb-5 pl-4 last:pb-0">
      <span aria-hidden="true" className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-primary" />
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-text">{labels.action(entry.action)}</span>
        <span className="text-xs text-text-muted">
          {who} · <span className="tabular-nums">{formatAuditTime(entry.occurredAt, i18n.language)}</span>
        </span>
      </div>
      {entry.hasDiff || entry.detailsHidden ? (
        <>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((value) => !value)}
            className="flex w-fit items-center gap-1 rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {expanded ? <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" /> : <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />}
            {expanded ? t('history.hideChanges') : t('history.showChanges')}
          </button>
          {expanded ? (
            <div id={panelId} className="flex flex-col gap-2">
              {detail.isPending ? (
                <CardSkeleton className="h-20" />
              ) : detail.isError ? (
                <div className="flex flex-col gap-2">
                  <Alert
                    tone="danger"
                    title={t('drawer.error')}
                    description={detail.error instanceof ApiError ? translateApiError(detail.error) : t('drawer.errorHint')}
                  />
                  <Button type="button" variant="outline" className="w-fit" onClick={() => void detail.refetch()}>
                    {t('retry')}
                  </Button>
                </div>
              ) : (
                <>
                  {detail.data.entry.detailsHidden ? <Alert tone="info" title={t('detailsHidden.long')} /> : null}
                  {detail.data.diff.length > 0 ? (
                    <AuditDiffTable rows={detail.data.diff} />
                  ) : detail.data.entry.detailsHidden ? null : (
                    <p className="text-sm text-text-muted">{t('drawer.noChanges')}</p>
                  )}
                </>
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

/** The change timeline of one record (T-4712 D1): newest first, 50 at a time, each entry expands to its field-by-field diff. */
export function RecordHistoryDrawer({ open, onOpenChange, entityType, entityId, hasReviewPanel }: RecordHistoryDrawerProps) {
  const { t } = useAppTranslation('audit');
  const history = useAuditHistory(entityType, entityId, open);
  const entries = history.data?.pages.flatMap((page) => page.data) ?? [];
  const logHref = `/settings/audit?${new URLSearchParams({ range: 'custom', type: entityType, id: entityId }).toString()}`;

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={t('history.title')}
      description={t('history.description')}
      footer={
        <div className="px-4 py-3 sm:px-6">
          <Link
            to={logHref}
            onClick={() => onOpenChange(false)}
            className="text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('history.openInLog')}
          </Link>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {hasReviewPanel ? <Alert tone="info" title={t('history.reviewNote')} /> : null}
        {history.isPending ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-10 w-1/2" />
            <Skeleton className="h-10 w-3/5" />
          </div>
        ) : history.isError ? (
          <div className="flex flex-col gap-3">
            <Alert
              tone="danger"
              title={t('history.error')}
              description={history.error instanceof ApiError ? translateApiError(history.error) : t('drawer.errorHint')}
            />
            <Button type="button" variant="outline" className="w-fit" onClick={() => void history.refetch()}>
              {t('retry')}
            </Button>
          </div>
        ) : entries.length === 0 ? (
          <p className="text-sm text-text-muted">{t('history.empty')}</p>
        ) : (
          <>
            <ol className="ml-1 flex flex-col">
              {entries.map((entry) => (
                <HistoryItem key={entry.id} entry={entry} />
              ))}
            </ol>
            {history.hasNextPage ? (
              <Button type="button" variant="outline" className="w-fit" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
                {history.isFetchingNextPage ? t('history.loadingMore') : t('history.loadMore')}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </Drawer>
  );
}
