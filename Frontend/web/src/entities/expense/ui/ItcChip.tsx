import type { PurchaseItcEligibility } from '@books/shared';

import { enumLabel, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** A line's input tax credit treatment: Eligible, Blocked / ineligible or Reversal (the word, with a tone). Local to Expenses (T-1511 D2). */
export function ItcChip({ value }: { value: PurchaseItcEligibility }) {
  const { t } = useExpensesTranslation();
  return <StatusChip tone={statusTone('itc', value)} dot={false}>{enumLabel(t, 'itcEligibility', value)}</StatusChip>;
}
