import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import {
  getStatementSummary,
  getStatementTxn,
  listStatementTxns,
  statementKeys,
  keepPreviousStatementData,
} from '../../../shared/api/statement.js';
import type { StatementTxnsQuery } from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** A page of transactions with the whole-filter summary. `keepPreviousData` so paging never flashes a skeleton. */
export function useStatementTxns(query: StatementTxnsQuery, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: statementKeys.txns(companyKey, query),
    queryFn: () => listStatementTxns(query),
    placeholderData: keepPreviousStatementData(companyKey),
    enabled,
  });
}

/** One transaction by id (`null` while no detail panel is open). */
export function useStatementTxn(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: statementKeys.txn(companyKey, id ?? ''),
    queryFn: () => getStatementTxn(id as string),
    enabled: id !== null,
  });
}

const SUMMARY_POLL_INTERVAL_MS = 3000;

/**
 * The company-level settle progress. Refetches every 3 s while any upload is
 * still being read (U4), and when the count of in-flight uploads falls back to
 * zero it invalidates every statement query so the tables show the new rows.
 */
export function useStatementSummary(bankAccountId?: string) {
  const companyKey = useCompanyKey();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: statementKeys.summary(companyKey, bankAccountId),
    queryFn: () => getStatementSummary(bankAccountId),
    placeholderData: keepPreviousStatementData(companyKey),
    refetchInterval: (q) => ((q.state.data?.uploadsInFlight ?? 0) > 0 ? SUMMARY_POLL_INTERVAL_MS : false),
  });

  const inFlight = query.data?.uploadsInFlight;
  const previous = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (previous.current !== undefined && previous.current > 0 && inFlight === 0) {
      void queryClient.invalidateQueries({ queryKey: statementKeys.all(companyKey) });
    }
    previous.current = inFlight;
  }, [inFlight, queryClient, companyKey]);

  return query;
}
