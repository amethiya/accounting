import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** Marks a reverse-charge line: the buyer, not the supplier, pays the tax. */
export function RcmBadge() {
  const { t } = usePurchaseTranslation();
  return <StatusChip tone="info">{t('purchase:rcm.badge')}</StatusChip>;
}
