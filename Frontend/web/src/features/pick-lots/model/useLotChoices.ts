import { useQuery } from '@tanstack/react-query';

import { useDocumentDefaults } from '../../../entities/company-settings/index.js';
import { getLotChoices } from '../../../shared/api/lots.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** Whether this company keeps track of batches and serial numbers at all. */
export function useBatchesOn(): boolean {
  return useDocumentDefaults().data?.features.find((f) => f.key === 'stock_batches')?.enabled === true;
}

/**
 * The batches or serial numbers of one item that a line can name, or undefined when it has none to name. `companyId` is
 * the client on the review screen; whether that company uses batches is only known by asking, so a refusal means no.
 */
export function useLotChoices(itemId: string | undefined, godownId?: string, companyId?: string) {
  const sessionKey = useCompanyKey();
  const on = useBatchesOn();
  const allowed = usePermission('inventory.view');
  const company = companyId ?? sessionKey;
  const query = useQuery({
    // Under the inventory family, so posting a document or editing stock refreshes what is left.
    queryKey: ['inventory', company, 'lot-choices', itemId ?? '', godownId ?? ''],
    queryFn: ({ signal }) => getLotChoices({ itemId: itemId ?? '', ...(godownId ? { godownId } : {}) }, signal, companyId),
    enabled: itemId !== undefined && company !== '' && (companyId !== undefined || (on && allowed)),
    staleTime: 10_000,
    retry: false,
  });
  return query.data && query.data.tracking !== 'none' ? query.data : undefined;
}
