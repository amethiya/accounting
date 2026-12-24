import type { AdjustmentDetail, TransferDetail } from '@books/shared';
import { useState } from 'react';

import type { ApprovalEditorProps } from './ManualVoucherEditor.js';
import { useInventoryDoc } from '../../entities/inventory-doc/index.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { StockAdjustmentEntry } from '../../widgets/stock-adjustment-entry/index.js';
import { StockTransferEntry } from '../../widgets/stock-transfer-entry/index.js';

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

/**
 * Reviewer mode of the stock transfer entry (T-1208 D5): loads the transfer, lets the reviewer correct it, and saves
 * through the ordinary transfer update with the review item's company on that request. Save only: approving is a
 * separate, confirmed step. The company id comes from the review item, never typed in.
 */
export function StockTransferReviewEditor({ item, companyId, onSaved, onCancel }: ApprovalEditorProps) {
  const { t } = useReviewTranslation();
  const doc = useInventoryDoc('transfer', item.documentId, companyId);
  const [reloads, setReloads] = useState(0);
  if (doc.error) return <ApiErrorState error={doc.error} onRetry={() => void doc.refetch()} what={t('review:reviewScreen.edit.what')} />;
  if (!doc.data) return <Loading />;
  const data: TransferDetail = doc.data;
  return (
    <StockTransferEntry
      key={`${data.id}-${reloads}`}
      mode="edit"
      role="reviewer"
      companyId={companyId}
      doc={data}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}

/** Reviewer mode of the stock adjustment entry (T-1208 D5); same contract as the transfer editor. */
export function StockAdjustmentReviewEditor({ item, companyId, onSaved, onCancel }: ApprovalEditorProps) {
  const { t } = useReviewTranslation();
  const doc = useInventoryDoc('adjustment', item.documentId, companyId);
  const [reloads, setReloads] = useState(0);
  if (doc.error) return <ApiErrorState error={doc.error} onRetry={() => void doc.refetch()} what={t('review:reviewScreen.edit.what')} />;
  if (!doc.data) return <Loading />;
  const data: AdjustmentDetail = doc.data;
  return (
    <StockAdjustmentEntry
      key={`${data.id}-${reloads}`}
      mode="edit"
      role="reviewer"
      companyId={companyId}
      doc={data}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}
