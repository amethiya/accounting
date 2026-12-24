import { useState } from 'react';

import type { ApprovalEditorProps } from './ManualVoucherEditor.js';
import { useExpense } from '../../entities/expense/index.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { ExpenseEntry } from '../../widgets/expense-entry/index.js';
import { ExpenseReceiptPanel } from '../../widgets/expense-receipt-panel/index.js';

/**
 * Reviewer mode of the expense entry (T-1511 D8, Q-REV-05 A): loads the expense, lets the reviewer correct it before
 * approving (category and ITC are the primary edits), and saves through the ordinary expense update with the review
 * item's company on that request. Save only: approving is a separate, confirmed step. The company id comes from the
 * review item, never typed in.
 */
export function ExpenseReviewEditor({ item, companyId, onSaved, onCancel }: ApprovalEditorProps) {
  const { t } = useReviewTranslation();
  const doc = useExpense(item.documentId, companyId);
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
    <ExpenseEntry
      key={`${doc.data.id}-${reloads}`}
      mode="reviewer"
      companyId={companyId}
      doc={doc.data}
      receiptRegion={<ExpenseReceiptPanel receipts={doc.data.receipts} readOnly companyId={companyId} />}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}

/** The expense's receipts, read-only, inside the review document view so the reviewer sees them beside the figures (T-1512 D8). */
export function ExpenseAside({ documentId, companyId }: { documentId: string; companyId: string }) {
  const doc = useExpense(documentId, companyId);
  if (!doc.data) return null;
  return <ExpenseReceiptPanel receipts={doc.data.receipts} readOnly companyId={companyId} />;
}
