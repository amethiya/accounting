import type { SalesDocumentDetail } from '@books/shared';
import { useState } from 'react';

import { PostSalesDocumentDialog } from './PostSalesDocumentDialog.js';
import { usePrintAfterSave } from '../../../entities/company-settings/index.js';
import { fetchSalesPdf } from '../../../shared/api/salesPdf.js';
import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { usePostSalesDocument } from '../model/usePostSalesDocument.js';

export interface PostSalesDocumentActionProps {
  doc: SalesDocumentDetail;
  onPosted: (result: { document: SalesDocumentDetail; warnings: SalesDocumentDetail['issues']['warnings'] }) => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
  /** Defaults to an invoice; a credit note (T-1313) posts through its own endpoint and says so in the dialog. */
  type?: 'sales_invoice' | 'credit_note' | undefined;
}

/** "Post" on a draft (`sales.approve`): the confirmation with the voucher lines, then the post call. */
export function PostSalesDocumentAction({ doc, onPosted, onStale, onSubmitInstead, type = 'sales_invoice' }: PostSalesDocumentActionProps) {
  const { t } = useSalesTranslation();
  const [open, setOpen] = useState(false);
  const mutation = usePostSalesDocument(type);
  const printAfterSave = usePrintAfterSave(type, 'sales.print');

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({ id: doc.id, expectedVersion: doc.version });
      toast({ tone: 'success', title: t(type === 'credit_note' ? 'sales:creditNote.toast.posted' : 'sales:toast.posted', { number: result.document.number ?? '' }) });
      printAfterSave(() => fetchSalesPdf(type, doc.id, { copy: 'original' }));
      onPosted(result);
    } catch (error) {
      // A review-required answer is handled inside the dialog; anything else reloads the document.
      onStale();
      throw error;
    }
  }

  return (
    <Can permission="sales.approve">
      <Button type="button" onClick={() => setOpen(true)}>
        {t('sales:actions.post')}
      </Button>
      <PostSalesDocumentDialog docKind={type} open={open} onOpenChange={setOpen} doc={doc} warnings={doc.issues.warnings} onConfirm={confirm} onSubmitInstead={onSubmitInstead} />
    </Can>
  );
}
