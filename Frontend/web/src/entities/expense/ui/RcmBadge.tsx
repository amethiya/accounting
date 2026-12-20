import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** Marks a reverse-charge line: the buyer, not the vendor, pays the tax. */
export function RcmBadge() {
  const { t } = useExpensesTranslation();
  return <StatusChip tone="info">{t('expenses:rcm.badge')}</StatusChip>;
}
