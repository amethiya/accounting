import type { PurchaseDocumentDetail } from '@books/shared';
import { FilePlus2, FileStack } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ConvertPurchaseOrdersDialog } from './ConvertPurchaseOrdersDialog.js';
import { billPath, usePurchaseDefaults } from '../../../entities/purchase-document/index.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';

/** Fail closed: the actions show only once `GET /purchase/defaults` has said purchase orders are on. */
function usePurchaseOrdersOn(): boolean {
  return usePurchaseDefaults().data?.features.purchaseOrders === true;
}

function useOpenCreatedBill() {
  const { t } = usePurchaseTranslation();
  const navigate = useNavigate();
  return ({ document, orders }: { document: PurchaseDocumentDetail; orders: number }) => {
    toast({
      tone: 'success',
      title: orders > 1 ? t('purchase:convert.createdMany', { count: orders }) : t('purchase:convert.created'),
    });
    void navigate(billPath(document.id), { state: { changedId: document.id } });
  };
}

/** "Create bill" on an issued, open purchase order (`purchase.create`, feature on). Disabled, with the reason beside it, when the order is closed or fully billed. */
export function CreateBillFromOrderAction({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const on = usePurchaseOrdersOn();
  const [open, setOpen] = useState(false);
  const opened = useOpenCreatedBill();
  if (!on || doc.status !== 'issued') return null;
  const closed = doc.closedAt !== null;
  const billed = doc.derivedStatus === 'billed';
  const reason = closed ? t('purchase:order.createBillClosed') : billed ? t('purchase:order.createBillFullyBilled') : undefined;
  return (
    <Can permission="purchase.create">
      <Button type="button" disabled={closed || billed} title={reason} onClick={() => setOpen(true)}>
        <FilePlus2 aria-hidden="true" className="h-4 w-4" />
        {t('purchase:convert.createBill')}
      </Button>
      {reason ? <span className="self-center text-xs text-text-muted">{reason}</span> : null}
      <ConvertPurchaseOrdersDialog open={open} onOpenChange={setOpen} supplier={doc.supplier} initialOrderId={doc.id} onCreated={opened} />
    </Can>
  );
}

/** "Bill from orders" on the Bills list (`purchase.create`, feature on): pick a supplier, then one or more of its open orders. */
export function BillFromOrdersAction() {
  const { t } = usePurchaseTranslation();
  const on = usePurchaseOrdersOn();
  const [open, setOpen] = useState(false);
  const opened = useOpenCreatedBill();
  if (!on) return null;
  return (
    <Can permission="purchase.create">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <FileStack aria-hidden="true" className="h-4 w-4" />
        {t('purchase:convert.fromOrders')}
      </Button>
      <ConvertPurchaseOrdersDialog open={open} onOpenChange={setOpen} onCreated={opened} />
    </Can>
  );
}
