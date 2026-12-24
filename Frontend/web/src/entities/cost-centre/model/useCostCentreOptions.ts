import { useQuery } from '@tanstack/react-query';

import { companyKeyFor, listMasters, mastersKeys } from '../../../shared/api/masters.js';
import type { MasterListQueryFor } from '../../../shared/api/masters.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export interface CostCentreOption {
  id: string;
  name: string;
}

const NONE: CostCentreOption[] = [];
const QUERY = { status: 'active', pageSize: 100, sort: 'name:asc' } as const satisfies MasterListQueryFor<'cost-centres'>;

/**
 * The active cost centres to choose from. Empty until the company has made one, and screens show the field only when
 * the list is not empty, so a company that does not use cost centres never sees it.
 */
export function useCostCentreOptions(companyId?: string): CostCentreOption[] {
  const activeKey = useSessionStore((state) => companyKeyFor(state.activeCompanyId));
  const allowed = usePermission('masters.view');
  const query = useQuery({
    queryKey: mastersKeys.list(companyId ?? activeKey, 'cost-centres', QUERY),
    queryFn: () => listMasters('cost-centres', QUERY, companyId),
    enabled: allowed,
    staleTime: 60_000,
  });
  return query.data?.data ?? NONE;
}
