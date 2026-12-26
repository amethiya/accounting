import type { PurchaseDocumentDetail } from '@books/shared';
import { useState } from 'react';

import { PostPurchaseDocumentDialog } from './PostPurchaseDocumentDialog.js';
import { usePrintAfterSave } from '../../../entities/company-settings/index.js';
import { fetchPurchasePdf } from '../../../shared/api/purchase.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { usePostPurchaseBill } from '../model/usePostPurchaseBill.js';

export interface PostPurchaseDocumentActionProps {
  doc: PurchaseDocumentDetail;
  /** The document type; defaults to a bill. A debit note (T-1414) posts through its own endpoint and wording. */
  type?: 'purchase_bill' | 'debit_note' | undefined;
  onPosted: (result: { document: PurchaseDocumentDetail; warnings: PurchaseDocumentDetail['issues']['warnings'] }) => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/** "Post" on a draft (`purchase.approve`): the confirmation with the voucher lines, then the post call. */
export function PostPurchaseDocumentAction({ doc, type = 'purchase_bill', onPosted, onStale, onSubmitInstead }: PostPurchaseDocumentActionProps) {
  const { t } = usePurchaseTranslation();
  const [open, setOpen] = useState(false);
  const mutation = usePostPurchaseBill(type);
  const printAfterSave = usePrintAfterSave(type, 'purchase.print');

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({ id: doc.id, expectedVersion: doc.version });
      toast({ tone: 'success', title: t(type === 'debit_note' ? 'purchase:debitNote.toast.posted' : 'purchase:toast.posted', { number: result.document.number ?? '' }) });
      printAfterSave(() => fetchPurchasePdf(type, doc.id));
      onPosted(result);
    } catch (error) {
      // A review-required answer is handled inside the dialog; anything else reloads the document.
      onStale();
      throw error;
    }
  }

  return (
    <Can permission="purchase.approve">
      <Button type="button" onClick={() => setOpen(true)}>
        {t('purchase:actions.post')}
      </Button>
      <PostPurchaseDocumentDialog open={open} onOpenChange={setOpen} doc={doc} type={type} warnings={doc.issues.warnings} onConfirm={confirm} onSubmitInstead={onSubmitInstead} />
    </Can>
  );
}
