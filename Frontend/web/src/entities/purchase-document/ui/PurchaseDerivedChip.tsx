import { enumLabel, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';
import { parsePurchaseDerived } from '../model/filters.js';

/** A purchase order's billing state: Open, Partly billed, Billed or Closed (T-1404 D4). A value this build does not know shows nothing, so a new state never renders as a wrong word. */
export function PurchaseDerivedChip({ value }: { value: string | null }) {
  const { t } = usePurchaseTranslation();
  const known = parsePurchaseDerived(value ?? undefined);
  if (!known) return null;
  return <StatusChip tone={statusTone('purchaseDerived', known)}>{enumLabel(t, 'purchaseDerivedStatus', known)}</StatusChip>;
}
