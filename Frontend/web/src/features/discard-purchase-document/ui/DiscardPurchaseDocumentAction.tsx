import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { discardPurchaseDocument } from '../../../shared/api/purchase.js';
import type { PurchaseSegmentType } from '../../../shared/api/purchase.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardPurchaseDocumentActionProps {
  doc: { id: string; version: number };
  /** The document type; defaults to a bill. */
  type?: PurchaseSegmentType | undefined;
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard draft" (`purchase.edit`): drops an unnumbered draft that is not under review, behind a danger confirmation. */
export function DiscardPurchaseDocumentAction({ doc, type = 'purchase_bill', onDiscarded, onStale }: DiscardPurchaseDocumentActionProps) {
  const { t } = usePurchaseTranslation();
  const invalidate = useInvalidatePurchase();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => discardPurchaseDocument(type, doc.id, doc.version) });

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('purchase:toast.discarded') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="purchase.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('purchase:actions.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('purchase:discard.title')}
        description={t('purchase:discard.body')}
        consequences={
          <ul className="list-disc pl-5">
            <li>{t('purchase:discard.consequences.removed')}</li>
            <li>{t('purchase:discard.consequences.number')}</li>
          </ul>
        }
        confirmLabel={t('purchase:discard.confirm')}
        onConfirm={confirm}
      />
    </Can>
  );
}
