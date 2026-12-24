import { useState } from 'react';

import { SettleBalanceDialog } from './SettleBalanceDialog.js';
import { useSettlements } from '../../../entities/banking-document/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert, Button } from '../../../shared/ui/index.js';
import { SETTLE_CREATE_KEY } from '../model/settleTarget.js';
import type { SettleTarget, SettleTargetType } from '../model/settleTarget.js';

export interface SettleRemainingNoticeProps {
  /** The party of the receipt or payment that was just posted. */
  party: { id: string; name: string };
  /** What the posted document was allocated to. Only invoices and bills are offered. */
  allocations: readonly { targetType: string; targetId: string; number: string }[];
}

/**
 * After a receipt or payment posts for less than an invoice or bill owes (T-4214 D1), offers "Settle the remaining amount". It reads
 * the document's live balance (never the stale allocation figure) and shows nothing when the balance is zero or the user cannot create
 * the note.
 */
export function SettleRemainingNotice({ party, allocations }: SettleRemainingNoticeProps) {
  const first = allocations.find((a) => a.targetType === 'sales_invoice' || a.targetType === 'purchase_bill');
  const targetType = (first?.targetType ?? 'sales_invoice') as SettleTargetType;
  const canCreate = usePermission(SETTLE_CREATE_KEY[targetType]);
  const settlements = useSettlements(targetType, first ? [first.targetId] : [], Boolean(first) && canCreate);
  const [open, setOpen] = useState(false);
  const { t } = useBankingTranslation();
  const view = first ? settlements.data?.get(first.targetId) : undefined;
  if (!first || !canCreate || !view || !isPositiveMoney(view.balance)) return null;
  const target: SettleTarget = { targetType, id: first.targetId, number: view.number ?? first.number, party, balance: view.balance };
  const amount = formatMoney(view.balance);
  return (
    <>
      <Alert
        tone="info"
        title={t('banking:settle.remainingTitle', { number: target.number ?? '', amount, verb: t(targetType === 'sales_invoice' ? 'banking:settle.remainingVerbReceive' : 'banking:settle.remainingVerbPay') })}
        description={
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            {t('banking:settle.remainingAction', { amount })}
          </Button>
        }
      />
      <SettleBalanceDialog target={target} open={open} onOpenChange={setOpen} />
    </>
  );
}
