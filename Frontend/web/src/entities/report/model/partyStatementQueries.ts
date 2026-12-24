import { useQuery } from '@tanstack/react-query';

import { keepPreviousAccountingData } from '../../../shared/api/accounting.js';
import { getPartyStatement, partyStatementKeys } from '../../../shared/api/partyStatement.js';
import type { PartyStatementParams } from '../../../shared/api/partyStatement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** The party statement (T-1711 #1). `enabled` is false until a party is chosen and the range is one the server accepts. */
export function usePartyStatement(params: PartyStatementParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: partyStatementKeys.detail(companyKey, params),
    queryFn: () => getPartyStatement(params),
    enabled,
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}
