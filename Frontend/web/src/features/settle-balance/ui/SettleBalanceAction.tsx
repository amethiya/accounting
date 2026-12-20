import { Scale } from 'lucide-react';
import { useState } from 'react';

import { SettleBalanceDialog } from './SettleBalanceDialog.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { isPositiveMoney } from '../../../shared/lib/money.js';
import { Button, Can } from '../../../shared/ui/index.js';
import { SETTLE_CREATE_KEY } from '../model/settleTarget.js';
import type { SettleTarget } from '../model/settleTarget.js';

/**
 * The secondary "Settle balance" button of a posted invoice or bill that still has a balance (T-4214 D1), for `sales.create` or
 * `purchase.create` holders. It opens the choice between a credit/debit note and a write-off journal.
 */
export function SettleBalanceAction({ target }: { target: SettleTarget }) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  if (!isPositiveMoney(target.balance)) return null;
  return (
    <Can permission={SETTLE_CREATE_KEY[target.targetType]}>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Scale aria-hidden="true" className="h-4 w-4" />
        {t('banking:settle.action')}
      </Button>
      <SettleBalanceDialog target={target} open={open} onOpenChange={setOpen} />
    </Can>
  );
}
