import type { TdsKind } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import {
  getTdsDeposits,
  getTdsEntries,
  getTdsParties,
  getTdsPending,
  getTdsSections,
  getTdsSettings,
  getTdsSummary,
  tdsKeys,
} from '../../../shared/api/tds.js';
import type { TdsPeriod } from '../../../shared/api/tds.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

function useTdsQuery<T>(keyOf: (companyKey: string) => readonly unknown[], read: (signal: AbortSignal) => Promise<T>, staleTime = 0) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('tds.view');
  return useQuery({ queryKey: keyOf(companyKey), queryFn: ({ signal }) => read(signal), enabled: allowed && companyKey !== '', staleTime });
}

export const useTdsSections = () => useTdsQuery((k) => tdsKeys.sections(k), getTdsSections, 600_000);
export const useTdsSettings = () => useTdsQuery((k) => tdsKeys.settings(k), getTdsSettings);
export const useTdsSummary = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'summary', p), (s) => getTdsSummary(p, s));
export const useTdsPending = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'pending', p), (s) => getTdsPending(p, s));
export const useTdsEntries = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'entries', p), (s) => getTdsEntries(p, s));
export const useTdsDeposits = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'deposits', p), (s) => getTdsDeposits(p, s));
export const useTdsParties = (kind: TdsKind, taxYear: number) => useTdsQuery((k) => tdsKeys.parties(k, kind, taxYear), (s) => getTdsParties(kind, taxYear, s));
