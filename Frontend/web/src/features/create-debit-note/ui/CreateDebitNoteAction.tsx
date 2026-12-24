import type { DebitNoteKind, PurchaseDocumentDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createDebitNoteFromBill } from '../../../shared/api/purchase.js';
import type { PurchaseWrite } from '../../../shared/api/purchase.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Can, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, RadioCards } from '../../../shared/ui/index.js';

export interface CreateDebitNoteActionProps {
  /** A posted bill; the button is offered only then. */
  bill: Pick<PurchaseDocumentDetail, 'id' | 'status'>;
  /** The new draft was made: the page opens it. */
  onCreated: (result: PurchaseWrite) => void;
}

/**
 * "Create debit note" on a posted bill (`purchase.create`, T-1414 D1): a small dialog choosing Goods return or Value
 * adjustment, then `POST /purchase/bills/:id/debit-note`. The server prefills a return with every line's remaining
 * quantity and refuses (`PURCHASE_DEBIT_NOTE_EXCEEDS_BILL`, line 0) when nothing is left to return.
 */
export function CreateDebitNoteAction({ bill, onCreated }: CreateDebitNoteActionProps) {
  const { t } = usePurchaseTranslation();
  const invalidate = useInvalidatePurchase();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<DebitNoteKind>('return');
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: () => createDebitNoteFromBill(bill.id, kind) });

  useEffect(() => {
    if (open) {
      setKind('return');
      setError(null);
    }
  }, [open]);

  if (bill.status !== 'posted') return null;

  async function create() {
    setError(null);
    try {
      const result = await mutation.mutateAsync();
      void invalidate();
      setOpen(false);
      onCreated(result);
    } catch (e) {
      // Nothing left to return on the whole bill has no line to name: say it plainly.
      const nothingLeft = e instanceof ApiError && e.reason === 'PURCHASE_DEBIT_NOTE_EXCEEDS_BILL' && Number(e.params?.['lineNo']) === 0;
      setError(nothingLeft ? t('purchase:debitNote.create.nothingLeft') : translateApiError(e));
    }
  }

  return (
    <Can permission="purchase.create">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Undo2 aria-hidden="true" className="h-4 w-4" />
        {t('purchase:debitNote.create.button')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !mutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('purchase:debitNote.create.title')}</DialogTitle>
            <DialogDescription>{t('purchase:debitNote.create.body')}</DialogDescription>
          </DialogHeader>
          <RadioCards
            aria-label={t('purchase:debitNote.create.kindLabel')}
            columns={2}
            value={kind}
            onValueChange={(v) => setKind(v === 'adjustment' ? 'adjustment' : 'return')}
            options={[
              { value: 'return', label: t('purchase:debitNote.create.return'), description: t('purchase:debitNote.create.returnHelp') },
              { value: 'adjustment', label: t('purchase:debitNote.create.adjustment'), description: t('purchase:debitNote.create.adjustmentHelp') },
            ]}
          />
          {error ? <Alert tone="danger" title={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={mutation.isPending} onClick={() => void create()}>
              {t('purchase:debitNote.create.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
