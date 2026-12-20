import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { discardCreditNote, discardSalesDocument } from '../../../shared/api/sales.js';
import type { SalesSegmentType } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardSalesDocumentActionProps {
  doc: { id: string; version: number };
  /** The document type; defaults to an invoice. */
  type?: SalesSegmentType | 'credit_note' | undefined;
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard draft" (`sales.edit`): drops an unnumbered draft that is not under review, behind a danger confirmation. */
export function DiscardSalesDocumentAction({ doc, type = 'sales_invoice', onDiscarded, onStale }: DiscardSalesDocumentActionProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => (type === 'credit_note' ? discardCreditNote(doc.id, doc.version) : discardSalesDocument(type, doc.id, doc.version)) });

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('sales:toast.discarded') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="sales.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('sales:actions.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('sales:discard.title')}
        description={t('sales:discard.body')}
        confirmLabel={t('sales:discard.confirm')}
        consequences={
          <ul>
            <li>{t('sales:discard.consequence1')}</li>
            <li>{t('sales:discard.consequence2')}</li>
          </ul>
        }
        onConfirm={confirm}
      />
    </Can>
  );
}
