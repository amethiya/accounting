import { HandCoins } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { recordPaymentTarget, useSettlements } from '../../../entities/banking-document/index.js';
import type { RecordTargetType } from '../../../entities/banking-document/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

const VIEW_KEY: Record<RecordTargetType, string> = { sales_invoice: 'sales.view', purchase_bill: 'purchase.view', expense: 'expenses.view' };

export interface RecordDocumentPaymentActionProps {
  targetType: RecordTargetType;
  targetId: string;
  /** The customer, supplier or vendor party of the document; a document without one (typed vendor) cannot be settled here. */
  partyId: string | null | undefined;
  /** `primary` when this is the page's one next action (a posted invoice that still owes money). Default `outline`. */
  variant?: 'primary' | 'outline';
}

/**
 * "Record receipt", "Record payment" or "Record refund" on a posted invoice, bill or payable expense while its balance is not
 * zero, for `banking.create` holders (T-1612 D3). It opens the Banking entry form with the party and this document's full balance
 * preallocated (the form reads the query). A Sales User, who has no banking key, gets the receipt dialog instead
 * (`features/record-invoice-receipt`); nobody else sees a button (fail-closed).
 */
export function RecordDocumentPaymentAction({ targetType, targetId, partyId, variant = 'outline' }: RecordDocumentPaymentActionProps) {
  const { t } = useBankingTranslation();
  const navigate = useNavigate();
  const canRecord = usePermission('banking.create');
  const canView = usePermission(VIEW_KEY[targetType]);
  const settlement = useSettlements(targetType, [targetId], canView && canRecord);
  const view = settlement.data?.get(targetId);
  if (!canRecord || !partyId || !view || /^-?0+(\.0+)?$/.test(view.balance)) return null;

  const { path, refund } = recordPaymentTarget(targetType, partyId, targetId, view.balance);
  const label = refund ? t('banking:payments.recordRefund') : targetType === 'sales_invoice' ? t('banking:payments.recordReceipt') : t('banking:payments.recordPayment');
  return (
    <Button type="button" variant={variant} onClick={() => void navigate(path)}>
      <HandCoins aria-hidden="true" className="h-4 w-4" />
      {label}
    </Button>
  );
}
