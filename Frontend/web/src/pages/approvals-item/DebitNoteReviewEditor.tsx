import { useState } from 'react';

import type { ApprovalEditorProps } from './ManualVoucherEditor.js';
import { usePurchaseDocument } from '../../entities/purchase-document/index.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { DebitNoteEntry } from '../../widgets/debit-note-entry/index.js';

/**
 * Reviewer mode of the debit note form (T-1414 D4, Q-REV-05 A): loads the debit note, lets the reviewer correct it before
 * approving, and saves through the ordinary debit note update with the review item's company on that request. Save only:
 * approving is a separate, confirmed step. The company id comes from the review item, never typed in.
 */
export function DebitNoteReviewEditor({ item, companyId, onSaved, onCancel }: ApprovalEditorProps) {
  const { t } = useReviewTranslation();
  const doc = usePurchaseDocument('debit_note', item.documentId, companyId);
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
    <DebitNoteEntry
      key={`${doc.data.id}-${reloads}`}
      mode="reviewer"
      companyId={companyId}
      doc={doc.data}
      onDone={() => onSaved()}
      onCancel={onCancel}
      onReload={() => void doc.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}
