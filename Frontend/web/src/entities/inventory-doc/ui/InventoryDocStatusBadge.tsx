import type { InventoryDocStatus } from '@books/shared';

import { enumLabel, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** The document's lifecycle status as a dot, a word and a tone (design system section 7): draft neutral, posted success, voided danger, discarded neutral. */
export function InventoryDocStatusBadge({ status }: { status: InventoryDocStatus }) {
  const { t } = useInventoryTranslation();
  return <StatusChip tone={statusTone('inventory', status)}>{enumLabel(t, 'inventoryDocStatus', status)}</StatusChip>;
}
