import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { voidCreditNote, voidSalesDocument } from '../../../shared/api/sales.js';
import type { SalesSegmentType } from '../../../shared/api/sales.js';
import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface VoidSalesDocumentActionProps {
  doc: { id: string; version: number; number: string | null };
  /** The document type; defaults to an invoice. Quotations, orders and challans are cancelled the same way (T-1312 D4). */
  type?: SalesSegmentType | 'credit_note' | undefined;
  onVoided: () => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
}

/**
 * "Cancel invoice" (`sales.delete`): a posted invoice is cancelled with a written reason. The number stays in the
 * register, the voucher is voided and the stock comes back (T-1302 D8). The button says Cancel, the API says void.
 */
export function VoidSalesDocumentAction({ doc, type = 'sales_invoice', onVoided, onStale }: VoidSalesDocumentActionProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: (reason: string) => (type === 'credit_note' ? voidCreditNote(doc.id, doc.version, reason) : voidSalesDocument(type, doc.id, doc.version, reason)) });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } catch (error) {
      onStale();
      throw error;
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: t(`sales:toast.cancelled.${type}`) });
    onVoided();
  }

  return (
    <Can permission="sales.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('sales:actions.cancelInvoice')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t(`sales:cancel.title.${type}`)}
        description={t(`sales:cancel.body.${type}`, { number: doc.number ?? '' })}
        reasonLabel={t('sales:cancel.reason')}
        confirmLabel={t(`sales:cancel.confirm.${type}`)}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
      >
        <ul className="list-disc pl-5 text-sm text-text">
          <li>{t(`sales:cancel.consequences.${type}`)}</li>
          <li>{t('sales:cancel.consequences.register')}</li>
        </ul>
      </ReasonDialog>
    </Can>
  );
}
