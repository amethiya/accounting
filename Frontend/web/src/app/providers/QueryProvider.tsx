import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { ApiError } from '../../shared/api/client.js';
import { actingKeyOf } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';

interface QueryProviderProps {
  children: ReactNode;
}

/**
 * Owns the app's `QueryClient` and the tenant-leak guards HANDOFF §9.8
 * requires (T-0311 WP-D):
 *
 * - a sign-out clears every cached query outright — a subsequent sign-in as
 *   a different user must never render a previous user's data, even
 *   momentarily (AC #11);
 * - switching the acting context (a company or a practice scope, T-0603 D3) drops every
 *   tenant-bound query: masters, statement, the practice client list, the access screen and
 *   the switcher's own results (their `via` labels depend on who is asking);
 * - switching the active company drops every `['masters', ...]` and
 *   `['statement', ...]` query —
 *   masters query keys are also namespaced by the company key
 *   (`shared/api/masters.ts`'s `mastersKeys`, WP-E), so this is defense in
 *   depth: a stale cache entry can never be served under another company;
 * - a 4xx `ApiError` (permission/not-found/conflict — nothing a retry could
 *   fix) never retries; network failures (`ApiError.status === 0`) and 5xx
 *   keep one retry, same as the previous blanket `retry: 1` default.
 */
export function QueryProvider({ children }: QueryProviderProps) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (failureCount, error) => {
              if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
                return false;
              }
              return failureCount < 1;
            },
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  useEffect(() => {
    // `subscribe`'s `previousState` argument (also relied on by
    // shared/api/client.ts) is what lets this react to a *transition* into
    // 'anonymous' or a *change* of company, rather than clearing on every
    // unrelated store update.
    return useSessionStore.subscribe((state, previousState) => {
      if (state.status === 'anonymous' && previousState.status !== 'anonymous') {
        client.clear();
      }
      if (
        state.activeCompanyId !== previousState.activeCompanyId ||
        actingKeyOf(state.actingContext) !== actingKeyOf(previousState.actingContext)
      ) {
        void client.removeQueries({ queryKey: ['masters'] });
        // Statement data is company-scoped too: drop it on a switch so nothing
        // from the previous company can be served, even briefly (T-0411 AC 15).
        void client.removeQueries({ queryKey: ['statement'] });
        // The books are company-scoped too (T-0805): nothing from the previous company may be served.
        void client.removeQueries({ queryKey: ['accounting'] });
        void client.removeQueries({ queryKey: ['practice'] });
        void client.removeQueries({ queryKey: ['access'] });
        void client.removeQueries({ queryKey: ['switcher'] });
        void client.removeQueries({ queryKey: ['users'] });
        void client.removeQueries({ queryKey: ['company'] });
        // Company settings and number series (T-0903 D8): keys are namespaced by company id, dropped anyway.
        void client.removeQueries({ queryKey: ['settings'] });
        // The review pipeline (T-1005): status, items, timelines and comments are company-scoped.
        void client.removeQueries({ queryKey: ['review'] });
        // Inventory (T-1207): stock, godowns and valuation are company-scoped.
        void client.removeQueries({ queryKey: ['inventory'] });
        // Expenses (T-1511): documents, defaults and categories are company-scoped.
        void client.removeQueries({ queryKey: ['expenses'] });
        // Budgets and cost-centre figures (T-5302) are company-scoped.
        void client.removeQueries({ queryKey: ['budgets'] });
        // Group reports (T-5303): access to each company is decided again after a switch.
        void client.removeQueries({ queryKey: ['company-groups'] });
      }
    });
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
