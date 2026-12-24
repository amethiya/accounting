import type { PurchaseDocumentDetail } from '@books/shared';
import { useState } from 'react';

import { IssuePurchaseOrderDialog } from './IssuePurchaseOrderDialog.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { useIssuePurchaseOrder } from '../model/useIssuePurchaseOrder.js';

export interface IssuePurchaseOrderActionProps {
  doc: PurchaseDocumentDetail;
  onIssued: (result: { document: PurchaseDocumentDetail; warnings: PurchaseDocumentDetail['issues']['warnings'] }) => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/** "Issue" on a draft purchase order (`purchase.create`, Q-PUR-16 A): the confirmation, then the issue call. */
export function IssuePurchaseOrderAction({ doc, onIssued, onStale, onSubmitInstead }: IssuePurchaseOrderActionProps) {
  const { t } = usePurchaseTranslation();
  const [open, setOpen] = useState(false);
  const mutation = useIssuePurchaseOrder();

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({ id: doc.id, expectedVersion: doc.version });
      toast({
        tone: 'success',
        title: t('purchase:order.toast.issued', { number: result.document.number ?? '' }),
      });
      onIssued(result);
    } catch (error) {
      onStale();
      throw error;
    }
  }

  return (
    <Can permission="purchase.create">
      <Button type="button" onClick={() => setOpen(true)}>
        {t('purchase:order.actions.issue')}
      </Button>
      <IssuePurchaseOrderDialog open={open} onOpenChange={setOpen} doc={doc} warnings={doc.issues.warnings} onConfirm={confirm} onSubmitInstead={onSubmitInstead} />
    </Can>
  );
}
