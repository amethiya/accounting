import { useState } from 'react';

import type { ApprovalEditorProps } from './ManualVoucherEditor.js';
import { useBankingDocument } from '../../entities/banking-document/index.js';
import type { BankingKind } from '../../shared/api/banking.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { BankingDocumentEntry } from '../../widgets/banking-document-entry/index.js';

/**
 * Reviewer mode of the receipt, payment and contra entry (T-1611 D8, Q-REV-05 A): loads the document, lets the reviewer correct it before
 * approving (the allocation grid is the main edit), and saves through the ordinary update with the review item's company on that
 * request. Save only: approving is a separate, confirmed step. The company id comes from the review item, never typed in.
 */
function BankingReviewEditor({ kind, item, companyId, onSaved, onCancel }: ApprovalEditorProps & { kind: BankingKind }) {
  const { t } = useReviewTranslation();
  const doc = useBankingDocument(kind, item.documentId, companyId);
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
    <BankingDocumentEntry
      key={`${doc.data.id}-${reloads}`}
      kind={kind}
      mode="reviewer"
      companyId={companyId}
      doc={doc.data}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}

export function ReceiptReviewEditor(props: ApprovalEditorProps) {
  return <BankingReviewEditor kind="receipts" {...props} />;
}

export function PaymentReviewEditor(props: ApprovalEditorProps) {
  return <BankingReviewEditor kind="payments" {...props} />;
}

export function ContraReviewEditor(props: ApprovalEditorProps) {
  return <BankingReviewEditor kind="contras" {...props} />;
}
