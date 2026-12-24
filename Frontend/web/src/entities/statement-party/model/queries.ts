import { useQuery } from '@tanstack/react-query';

import { getCompanyState } from '../../../shared/api/companies.js';
import { getStatementParty, keepPreviousStatementData, listStatementParties, statementKeys } from '../../../shared/api/statement.js';
import type { StatementPartiesQuery } from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/** A page of statement parties with their counts and side totals. */
export function useStatementParties(query: StatementPartiesQuery, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: statementKeys.parties(companyKey, query),
    queryFn: () => listStatementParties(query),
    placeholderData: keepPreviousStatementData(companyKey),
    enabled,
  });
}

/** One party (with aliases, `mastersMatches` and `sidesPresent`). `null` id or `enabled: false` = no request. */
export function useStatementParty(id: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: statementKeys.party(companyKey, id ?? ''),
    queryFn: () => getStatementParty(id as string),
    enabled: id !== null && enabled,
  });
}

/**
 * The active company's own state code, used only to PREFILL "State (place of
 * supply)" for a new Masters party. Empty when the company has none, when the
 * caller lacks `company.view`, or while loading: the user must confirm the
 * state either way. The company id comes from the session's tenant context.
 */
export function useCompanyStateCode(): string {
  const companyKey = useCompanyKey();
  // The active company, falling back to a company-shaped default scope (a
  // single-company user never switches, so `activeCompanyId` stays null) —
  // the same rule as the shell's CompanySwitcher.
  const companyId = useSessionStore(
    (state) =>
      state.activeCompanyId ?? (state.defaultScope?.scopeType === 'company' ? state.defaultScope.scopeId : null),
  );
  const canViewCompany = usePermission('company.view');
  const query = useQuery({
    queryKey: [...statementKeys.all(companyKey), 'company-state', companyId] as const,
    queryFn: () => getCompanyState(companyId as string),
    enabled: canViewCompany && companyId !== null,
    staleTime: 5 * 60 * 1000,
  });
  return query.data?.stateCode ?? '';
}
