import type { LedgerGroupResponse } from '@books/shared';

import { ledgerGroupPath } from './path.js';
import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function ledgerGroupDescriptionItems(
  group: LedgerGroupResponse,
  byId: ReadonlyMap<string, LedgerGroupResponse>,
  t: MastersT,
): DescriptionItem[] {
  return [
    { label: t('masters:ledgerGroup.field.nature.label'), value: enumLabel(t, 'ledgerNature', group.nature) },
    { label: t('masters:ledgerGroup.field.parentId.label'), value: group.parentId ? ledgerGroupPath(group.parentId, byId) || '—' : '—' },
  ];
}
