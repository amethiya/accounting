import type { ItemType } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';

const ITEM_TYPES: readonly ItemType[] = ['goods', 'service'];

export function itemTypeOptions(t: MastersT): { value: ItemType; label: string }[] {
  return ITEM_TYPES.map((value) => ({ value, label: enumLabel(t, 'itemType', value) }));
}
