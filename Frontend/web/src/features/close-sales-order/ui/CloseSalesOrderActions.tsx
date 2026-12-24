import type { SalesDocumentDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { closeSalesOrder, reopenSalesOrder } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';

export interface CloseSalesOrderActionsProps {
  doc: SalesDocumentDetail;
  onChanged: () => void;
}

/**
 * "Close order" and "Reopen" on an issued sales order (`sales.edit`, T-1304 D7). Closing is for an order the customer
 * cancelled half-way; the reason is optional. A closed order cannot be converted until it is reopened.
 */
export function CloseSalesOrderActions({ doc, onChanged }: CloseSalesOrderActionsProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const closeMutation = useMutation({ mutationFn: () => closeSalesOrder(doc.id, doc.version, reason.trim() || undefined) });
  const reopenMutation = useMutation({ mutationFn: () => reopenSalesOrder(doc.id, doc.version) });
  if (doc.status !== 'issued') return null;
  const closed = doc.closedAt !== null;

  async function close() {
    setError(null);
    try {
      await closeMutation.mutateAsync();
      toast({ tone: 'success', title: t('sales:toast.orderClosed') });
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
      toast({ tone: 'success', title: t('sales:toast.orderReopened') });
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      void invalidate();
      onChanged();
    }
  }

  return (
    <Can permission="sales.edit">
      {closed ? (
        <Button type="button" variant="outline" loading={reopenMutation.isPending} onClick={() => void reopen()}>
          {t('sales:actions.reopenOrder')}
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
          {t('sales:actions.closeOrder')}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(next) => !closeMutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('sales:closeOrder.title')}</DialogTitle>
            <DialogDescription>{t('sales:closeOrder.body', { number: doc.number ?? '' })}</DialogDescription>
          </DialogHeader>
          <ul className="list-disc pl-5 text-sm text-text">
            <li>{t('sales:closeOrder.consequence1')}</li>
            <li>{t('sales:closeOrder.consequence2')}</li>
          </ul>
          <div className="flex flex-col gap-1">
            <label htmlFor={reasonId} className="text-sm font-medium text-text">
              {t('sales:closeOrder.reason')}
            </label>
            <Textarea id={reasonId} value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} />
          </div>
          {error ? <Alert tone="danger" title={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={closeMutation.isPending} onClick={() => setOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={closeMutation.isPending} onClick={() => void close()}>
              {t('sales:closeOrder.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
