import type { LedgerResponse } from '@books/shared';
import { useQueries } from '@tanstack/react-query';

import { companyKeyFor, getMaster, mastersKeys } from '../../../shared/api/masters.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/**
 * Resolves a page's worth of `ledgerId`s to ledger names (T-0311 WP-E2's
 * "Name resolution without new endpoints" — the expense-category response
 * only carries the id). De-duplicated and capped at 50 ids per the ticket,
 * each fetched via `GET /masters/ledgers/:id` and cached under the same
 * query key `entities/master`'s `useMasterDetail` uses, so opening a
 * category's own detail panel doesn't refetch what the list already has.
 */
export function useResolvedLedgerNames(ledgerIds: readonly (string | null)[]): Map<string, string> {
  const companyKey = useSessionStore((state) => companyKeyFor(state.activeCompanyId));
  const uniqueIds = Array.from(new Set(ledgerIds.filter((id): id is string => id !== null))).slice(0, 50);

  const results = useQueries({
    queries: uniqueIds.map((id) => ({
      queryKey: mastersKeys.detail(companyKey, 'ledgers', id),
      queryFn: () => getMaster('ledgers', id),
    })),
  });

  const byId = new Map<string, string>();
  uniqueIds.forEach((id, index) => {
    const data = results[index]?.data as LedgerResponse | undefined;
    if (data) {
      byId.set(id, data.name);
    }
  });
  return byId;
}

/** `"—"` for `null` or an id `useResolvedLedgerNames` hasn't resolved (yet, or a page-cap miss) — never throws. */
export function resolveLedgerName(ledgerId: string | null, byId: ReadonlyMap<string, string>): string {
  if (!ledgerId) {
    return '—';
  }
  return byId.get(ledgerId) ?? '—';
}
