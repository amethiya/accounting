import { useState } from 'react';

import type { ApprovalEditorProps } from './ManualVoucherEditor.js';
import { usePurchaseDocument } from '../../entities/purchase-document/index.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { PurchaseAttachmentsPane } from '../../widgets/purchase-attachments/index.js';
import { PurchaseDocumentEntry } from '../../widgets/purchase-document-entry/index.js';
import type { PurchaseEntryDocumentType } from '../../widgets/purchase-document-entry/index.js';

/**
 * Reviewer mode of the bill entry (T-1411 D8, Q-REV-05 A): loads the bill, lets the reviewer correct it before
 * approving (the ITC column is the primary edit), and saves through the ordinary bill update with the review item's
 * company on that request. Save only: approving is a separate, confirmed step. The company id comes from the review
 * item, never typed in.
 */
function PurchaseReviewEditor({ documentType, item, companyId, onSaved, onCancel }: ApprovalEditorProps & { documentType: PurchaseEntryDocumentType }) {
  const { t } = useReviewTranslation();
  const doc = usePurchaseDocument(documentType, item.documentId, companyId);
  const [reloads, setReloads] = useState(0);
  if (doc.error) return <ApiErrorState error={doc.error} onRetry={() => void doc.refetch()} what={t('review:reviewScreen.edit.what')} />;
  if (!doc.data) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  return (
    <PurchaseDocumentEntry
      key={`${doc.data.id}-${reloads}`}
      mode="reviewer"
      documentType={documentType}
      companyId={companyId}
      doc={doc.data}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}

export const PurchaseBillReviewEditor = (props: ApprovalEditorProps) => <PurchaseReviewEditor documentType="purchase_bill" {...props} />;
/** A purchase order is corrected the same way (T-1413 D6); approving it issues it, with no accounting entry. */
export const PurchaseOrderReviewEditor = (props: ApprovalEditorProps) => <PurchaseReviewEditor documentType="purchase_order" {...props} />;

/** The document's attached source files, read-only, beside the review snapshot (T-1412 D4). The company is the review item's. */
export function PurchaseBillAside({ documentId, companyId }: { documentId: string; companyId: string }) {
  return <PurchaseAttachmentsPane documentId={documentId} documentStatus="draft" companyId={companyId} readOnly />;
}
