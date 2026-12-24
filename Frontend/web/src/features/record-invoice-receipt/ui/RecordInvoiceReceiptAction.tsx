import { HandCoins } from 'lucide-react';
import { useState } from 'react';

import { RecordInvoiceReceiptDialog } from './RecordInvoiceReceiptDialog.js';
import { useSettlements } from '../../../entities/banking-document/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

export interface RecordInvoiceReceiptActionProps {
  invoiceId: string;
  invoiceNumber: string;
  customer: { id: string; name: string };
  /** `primary` when this is the page's one next action. Default `outline`. */
  variant?: 'primary' | 'outline';
}

/**
 * "Record receipt" for a Sales User (T-1612 D4): holders of `sales.create` without `banking.create` (those get the full Banking form
 * from `RecordDocumentPaymentAction`). Shown on a posted invoice that still owes money; a credit balance (a refund) is not theirs
 * to record. The dialog only saves a draft and submits it to the accountant.
 */
export function RecordInvoiceReceiptAction({ invoiceId, invoiceNumber, customer, variant = 'outline' }: RecordInvoiceReceiptActionProps) {
  const { t } = useBankingTranslation();
  const canBanking = usePermission('banking.create');
  const canSalesReceipt = usePermission('sales.create');
  const canView = usePermission('sales.view');
  const [open, setOpen] = useState(false);
  const enabled = canSalesReceipt && !canBanking && canView;
  const view = useSettlements('sales_invoice', [invoiceId], enabled).data?.get(invoiceId);
  if (!enabled || !view || view.balance.startsWith('-') || /^0+(\.0+)?$/.test(view.balance)) return null;
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        <HandCoins aria-hidden="true" className="h-4 w-4" />
        {t('banking:payments.recordReceipt')}
      </Button>
      {open ? <RecordInvoiceReceiptDialog open onOpenChange={setOpen} invoice={{ id: invoiceId, number: invoiceNumber, partyId: customer.id, partyName: customer.name }} /> : null}
    </>
  );
}
