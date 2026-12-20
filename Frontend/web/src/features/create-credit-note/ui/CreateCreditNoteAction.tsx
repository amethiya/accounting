import type { CreditNoteKind, SalesDocumentDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createCreditNoteFromInvoice } from '../../../shared/api/sales.js';
import type { SalesWrite } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Can, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, RadioCards } from '../../../shared/ui/index.js';

export interface CreateCreditNoteActionProps {
  /** A posted invoice; the button is offered only then. */
  invoice: Pick<SalesDocumentDetail, 'id' | 'status'>;
  /** The new draft was made: the page opens it. */
  onCreated: (result: SalesWrite) => void;
}

/**
 * "Create credit note" on a posted invoice (`sales.create`, T-1313 D1): a small dialog choosing Goods return or Value
 * adjustment, then `POST /sales/invoices/:id/credit-note`. The server prefills a return with every line's remaining
 * quantity and refuses (`SALES_CREDIT_NOTE_EXCEEDS_INVOICE`) when nothing is left to return.
 */
export function CreateCreditNoteAction({ invoice, onCreated }: CreateCreditNoteActionProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CreditNoteKind>('return');
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: () => createCreditNoteFromInvoice(invoice.id, kind) });

  useEffect(() => {
    if (open) {
      setKind('return');
      setError(null);
    }
  }, [open]);

  if (invoice.status !== 'posted') return null;

  async function create() {
    setError(null);
    try {
      const result = await mutation.mutateAsync();
      void invalidate();
      setOpen(false);
      onCreated(result);
    } catch (e) {
      // Nothing left to return on the whole invoice has no line to name: say it plainly.
      const nothingLeft = e instanceof ApiError && e.reason === 'SALES_CREDIT_NOTE_EXCEEDS_INVOICE' && Number(e.params?.['lineNo']) === 0;
      setError(nothingLeft ? t('sales:creditNote.create.nothingLeft') : translateApiError(e));
    }
  }

  return (
    <Can permission="sales.create">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Undo2 aria-hidden="true" className="h-4 w-4" />
        {t('sales:creditNote.create.button')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !mutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('sales:creditNote.create.title')}</DialogTitle>
            <DialogDescription>{t('sales:creditNote.create.body')}</DialogDescription>
          </DialogHeader>
          <RadioCards
            aria-label={t('sales:creditNote.create.kindLabel')}
            columns={2}
            value={kind}
            onValueChange={(v) => setKind(v === 'adjustment' ? 'adjustment' : 'return')}
            options={[
              { value: 'return', label: t('sales:creditNote.create.return'), description: t('sales:creditNote.create.returnHelp') },
              { value: 'adjustment', label: t('sales:creditNote.create.adjustment'), description: t('sales:creditNote.create.adjustmentHelp') },
            ]}
          />
          {error ? <Alert tone="danger" title={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={mutation.isPending} onClick={() => void create()}>
              {t('sales:creditNote.create.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
