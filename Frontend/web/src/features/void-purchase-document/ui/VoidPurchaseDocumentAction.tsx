import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { PurchaseDependentsList, isDependentsError, useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { voidPurchaseDocument } from '../../../shared/api/purchase.js';
import type { PurchaseSegmentType } from '../../../shared/api/purchase.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface VoidPurchaseDocumentActionProps {
  doc: { id: string; version: number; number: string | null };
  /** The document type; defaults to a bill. */
  type?: PurchaseSegmentType | undefined;
  onVoided: () => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
}

/**
 * "Cancel bill" (`purchase.delete`): a posted bill is cancelled with a written reason. The number stays in the
 * register, the voucher is voided and the stock it brought in is reversed (T-1402). The button says Cancel, the API says void.
 */
export function VoidPurchaseDocumentAction({ doc, type = 'purchase_bill', onVoided, onStale }: VoidPurchaseDocumentActionProps) {
  const { t } = usePurchaseTranslation();
  const invalidate = useInvalidatePurchase();
  const [open, setOpen] = useState(false);
  const order = type === 'purchase_order';
  const debit = type === 'debit_note';
  const mutation = useMutation({ mutationFn: (reason: string) => voidPurchaseDocument(type, doc.id, doc.version, reason) });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } catch (error) {
      onStale();
      throw error;
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: order ? t('purchase:order.toast.cancelled') : debit ? t('purchase:debitNote.toast.cancelled') : t('purchase:toast.cancelled') });
    onVoided();
  }

  return (
    <Can permission="purchase.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {order ? t('purchase:order.actions.cancel') : debit ? t('purchase:debitNote.actions.cancel') : t('purchase:actions.cancelBill')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={order ? t('purchase:order.cancel.title') : debit ? t('purchase:debitNote.cancel.title') : t('purchase:cancel.title')}
        description={order ? t('purchase:order.cancel.body', { number: doc.number ?? '' }) : debit ? t('purchase:debitNote.cancel.body', { number: doc.number ?? '' }) : t('purchase:cancel.body', { number: doc.number ?? '' })}
        reasonLabel={order ? t('purchase:order.cancel.reason') : t('purchase:cancel.reason')}
        confirmLabel={order ? t('purchase:order.cancel.confirm') : debit ? t('purchase:debitNote.actions.cancel') : t('purchase:cancel.confirm')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
        renderError={(error) => (isDependentsError(error) ? <PurchaseDependentsList error={error} /> : undefined)}
      >
        <ul className="list-disc pl-5 text-sm text-text">
          <li>{t(`purchase:cancel.consequences.${type}`)}</li>
          <li>{t('purchase:cancel.consequences.register')}</li>
        </ul>
      </ReasonDialog>
    </Can>
  );
}
