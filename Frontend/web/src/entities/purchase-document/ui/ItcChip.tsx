import type { PurchaseItcEligibility } from '@books/shared';

import { enumLabel, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** A line's input tax credit treatment: Eligible, Blocked / ineligible or Reversal (the word, with a tone). */
export function ItcChip({ value }: { value: PurchaseItcEligibility }) {
  const { t } = usePurchaseTranslation();
  return <StatusChip tone={statusTone('itc', value)}>{enumLabel(t, 'itcEligibility', value)}</StatusChip>;
}
