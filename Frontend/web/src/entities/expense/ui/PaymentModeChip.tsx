import type { ExpensePaymentMode } from '@books/shared';

import { enumLabel, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** "Paid now" or "Payable later" (T-1504 labels). Where the money came from is shown beside it in the list. */
export function PaymentModeChip({ value }: { value: ExpensePaymentMode }) {
  const { t } = useExpensesTranslation();
  return <StatusChip tone={value === 'payable' ? 'warning' : 'neutral'} dot={false}>{enumLabel(t, 'expensePaymentMode', value)}</StatusChip>;
}
