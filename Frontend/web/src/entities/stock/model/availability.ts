import { useQueries } from '@tanstack/react-query';

import { getStockSummary, inventoryDocKeys } from '../../../shared/api/inventory.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';

export interface AvailabilityGroup {
  /** The godown the quantity is read in; empty reads the company total (single-godown companies). */
  godownId: string;
  itemIds: readonly string[];
}

export interface AvailabilityRequest {
  /** The document date: stock "at the document date" (Q-REV-07 A). */
  asOf: string;
  groups: readonly AvailabilityGroup[];
  /** Per-request client for the reviewer editors. */
  companyId?: string | undefined;
}

/**
 * Available quantity per item and godown, from one batched `GET /inventory/stock?asOf&godownId&itemIds=` per
 * godown involved (T-1208 D3; a transfer has one godown, so one call), debounced so typing does not fire a request
 * per keystroke. `availableOf(godownId, itemId)` is a decimal string, or `undefined` while unknown or when the item
 * has no stock row. Informational only: the server's `STOCK_GOES_NEGATIVE` stays authoritative (Q-INV-05 A).
 */
export function useAvailability({ asOf, groups, companyId }: AvailabilityRequest): {
  availableOf: (godownId: string, itemId: string) => string | undefined;
  loading: boolean;
} {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  // One sorted, de-duplicated id list per godown; the debounced signature is what the queries key on.
  const merged = new Map<string, Set<string>>();
  for (const g of groups) {
    const set = merged.get(g.godownId) ?? new Set<string>();
    for (const id of g.itemIds) set.add(id);
    merged.set(g.godownId, set);
  }
  const signature = JSON.stringify({
    asOf,
    groups: [...merged.entries()].map(([godownId, ids]) => [godownId, [...ids].sort().slice(0, 100).join(',')]).sort(),
  });
  const settled = useDebouncedValue(signature, 250);
  const parsed = JSON.parse(settled) as { asOf: string; groups: Array<[string, string]> };

  const results = useQueries({
    queries: parsed.groups
      .filter(([, ids]) => ids !== '')
      .map(([godownId, ids]) => ({
        queryKey: inventoryDocKeys.available(companyKey, parsed.asOf, godownId, ids),
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          getStockSummary({ asOf: parsed.asOf, itemIds: ids, pageSize: 100, ...(godownId ? { godownId } : {}) }, signal, companyId),
        enabled: parsed.asOf !== '' && companyKey !== '',
        staleTime: 10_000,
      })),
  });

  const table = new Map<string, string>();
  parsed.groups
    .filter(([, ids]) => ids !== '')
    .forEach(([godownId], i) => {
      for (const row of results[i]?.data?.items ?? []) table.set(`${godownId}|${row.itemId}`, row.quantity);
    });

  const availableOf = (godownId: string, itemId: string): string | undefined => table.get(`${godownId}|${itemId}`);
  return { availableOf, loading: results.some((r) => r.isFetching) };
}
