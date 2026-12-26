import type { ItemGroupKind, ItemGroupResponse } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { fetchAllMasterPages, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

const NONE: ItemGroupResponse[] = [];

/** Every item group and category of the company, for pickers and filters. */
export function useItemGroups(): ItemGroupResponse[] {
  const companyKey = useCompanyKey();
  const query = useQuery({
    queryKey: mastersKeys.allOf(companyKey, 'item-groups'),
    queryFn: () => fetchAllMasterPages('item-groups', { status: 'all', pageSize: 200, sort: 'name:asc' }, 10),
    enabled: usePermission('masters.view'),
  });
  return query.data?.data ?? NONE;
}

/** The active ones of one kind, with the item's own even when that one was switched off since. */
export function itemGroupOptions(groups: readonly ItemGroupResponse[], kind: ItemGroupKind, currentId?: string | null): { value: string; label: string }[] {
  return groups.filter((g) => g.kind === kind && (g.status === 'active' || g.id === currentId)).map((g) => ({ value: g.id, label: g.name }));
}
