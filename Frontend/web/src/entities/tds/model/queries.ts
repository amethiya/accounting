import type { TdsKind } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import {
  getTdsDeposits,
  getTdsEntries,
  getTdsHeld,
  getTdsHeldInvoices,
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

function useTdsQuery<T>(keyOf: (companyKey: string) => readonly unknown[], read: (signal: AbortSignal) => Promise<T>, staleTime = 0, wanted = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('tds.view');
  return useQuery({ queryKey: keyOf(companyKey), queryFn: ({ signal }) => read(signal), enabled: wanted && allowed && companyKey !== '', staleTime });
}

export const useTdsSections = () => useTdsQuery((k) => tdsKeys.sections(k), getTdsSections, 600_000);
export const useTdsSettings = () => useTdsQuery((k) => tdsKeys.settings(k), getTdsSettings);
export const useTdsSummary = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'summary', p), (s) => getTdsSummary(p, s));
export const useTdsPending = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'pending', p), (s) => getTdsPending(p, s));
export const useTdsEntries = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'entries', p), (s) => getTdsEntries(p, s));
export const useTdsDeposits = (p: TdsPeriod) => useTdsQuery((k) => tdsKeys.period(k, 'deposits', p), (s) => getTdsDeposits(p, s));
export const useTdsParties = (kind: TdsKind, taxYear: number) => useTdsQuery((k) => tdsKeys.parties(k, kind, taxYear), (s) => getTdsParties(kind, taxYear, s));
export const useTdsHeld = (taxYear: number) => useTdsQuery((k) => tdsKeys.held(k, taxYear), (s) => getTdsHeld(taxYear, s));
/** The customer's unpaid invoices, for choosing which one the tax was held back from. */
export const useTdsHeldInvoices = (partyId: string | null) => useTdsQuery((k) => tdsKeys.heldInvoices(k, partyId ?? ''), (s) => getTdsHeldInvoices(partyId ?? '', s), 0, partyId !== null);
