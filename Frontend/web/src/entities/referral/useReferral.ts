import { useQuery } from '@tanstack/react-query';

import { billingKeys, getReferral } from '../../shared/api/billing.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../shared/hooks/usePermission.js';

/** This company's refer and earn page. Not asked for an accountant working in the client's books: the server refuses too. */
export function useReferral() {
  const { via } = useActingContext();
  const canView = usePermission('settings.view');
  const clientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';
  const queryKey = billingKeys.referral(useCompanyKey());
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getReferral(signal), enabled: clientSide && canView, staleTime: 60_000 });
  return { query, queryKey, clientSide };
}
