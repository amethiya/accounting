import type { PurchaseDocumentDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { closePurchaseOrder, reopenPurchaseOrder } from '../../../shared/api/purchase.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Can, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Textarea, toast } from '../../../shared/ui/index.js';

export interface ClosePurchaseOrderActionsProps {
  doc: PurchaseDocumentDetail;
  onChanged: () => void;
}

/**
 * "Close order" and "Reopen" on an issued purchase order (`purchase.edit`, T-1404 D5). Closing is for an order whose rest
 * the supplier will not deliver; the reason is optional. A closed order cannot be billed until it is reopened.
 */
export function ClosePurchaseOrderActions({ doc, onChanged }: ClosePurchaseOrderActionsProps) {
  const { t } = usePurchaseTranslation();
  const invalidate = useInvalidatePurchase();
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const closeMutation = useMutation({
    mutationFn: () => closePurchaseOrder(doc.id, doc.version, reason.trim() || undefined),
  });
  const reopenMutation = useMutation({
    mutationFn: () => reopenPurchaseOrder(doc.id, doc.version),
  });
  if (doc.status !== 'issued') return null;
  const closed = doc.closedAt !== null;

  async function close() {
    setError(null);
    try {
      await closeMutation.mutateAsync();
      toast({ tone: 'success', title: t('purchase:order.toast.closed') });
      setOpen(false);
      onChanged();
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      void invalidate();
    }
  }

  async function reopen() {
    try {
      await reopenMutation.mutateAsync();
      toast({ tone: 'success', title: t('purchase:order.toast.reopened') });
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      void invalidate();
      onChanged();
    }
  }

  return (
    <Can permission="purchase.edit">
      {closed ? (
        <Button type="button" variant="outline" loading={reopenMutation.isPending} onClick={() => void reopen()}>
          {t('purchase:order.actions.reopen')}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason('');
            setError(null);
            setOpen(true);
          }}
        >
          {t('purchase:order.actions.close')}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(next) => !closeMutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('purchase:order.close.title')}</DialogTitle>
            <DialogDescription>{t('purchase:order.close.body', { number: doc.number ?? '' })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            <label htmlFor={reasonId} className="text-sm font-medium text-text">
              {t('purchase:order.close.reason')}
            </label>
            <Textarea id={reasonId} value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} />
          </div>
          {error ? <Alert tone="danger" title={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={closeMutation.isPending} onClick={() => setOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={closeMutation.isPending} onClick={() => void close()}>
              {t('purchase:order.close.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
