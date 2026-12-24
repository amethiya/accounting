import { useState } from 'react';

import type { ApprovalEditorProps } from './ManualVoucherEditor.js';
import { useSalesDocument } from '../../entities/sales-document/index.js';
import type { SalesOrderLikeType } from '../../shared/api/sales.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { SalesDocumentEntry } from '../../widgets/sales-document-entry/index.js';

/**
 * Reviewer mode of the entry for a quotation, order or challan (T-1312 D6, Q-REV-05 A): loads the document, lets the
 * reviewer correct it before approving, and saves through the ordinary update with the review item's company on that
 * request. Save only: approving is a separate, confirmed step. The company id comes from the review item, never typed in.
 */
function SalesOrderLikeReviewEditor({ type, item, companyId, onSaved, onCancel }: ApprovalEditorProps & { type: SalesOrderLikeType }) {
  const { t } = useReviewTranslation();
  const doc = useSalesDocument(type, item.documentId, companyId);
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
    <SalesDocumentEntry
      key={`${doc.data.id}-${reloads}`}
      type={type}
      mode="reviewer"
      companyId={companyId}
      doc={doc.data}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}

export const QuotationReviewEditor = (props: ApprovalEditorProps) => <SalesOrderLikeReviewEditor type="quotation" {...props} />;
export const ProformaReviewEditor = (props: ApprovalEditorProps) => <SalesOrderLikeReviewEditor type="proforma_invoice" {...props} />;
export const SalesOrderReviewEditor = (props: ApprovalEditorProps) => <SalesOrderLikeReviewEditor type="sales_order" {...props} />;
export const ChallanReviewEditor = (props: ApprovalEditorProps) => <SalesOrderLikeReviewEditor type="delivery_challan" {...props} />;
