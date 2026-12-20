import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** The "Low" chip (warning tone, dot and word) for a row at or below its reorder level; the word always says it, never colour alone. */
export function LowStockChip() {
  const { t } = useInventoryTranslation();
  return <StatusChip tone="warning">{t('inventory:stock.lowChip')}</StatusChip>;
}
