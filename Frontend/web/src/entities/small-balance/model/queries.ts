import type { SmallBalanceSide, WriteOffSmallBalancesBody } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { bankingKeys, cancelSmallBalance, getSmallBalances, matchSmallBalance, writeOffSmallBalances } from '../../../shared/api/banking.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

export const BANKING_SMALL_BALANCES_PATH = '/banking/small-balances';

/** Documents paid except for a little, up to `upTo`, and the newest ones cleared. `null` while the limit typed is not usable. */
export function useSmallBalances(side: SmallBalanceSide, upTo: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.smallBalances(companyKey, side, upTo ?? ''),
    queryFn: ({ signal }) => getSmallBalances(side, upTo ?? '', signal),
    enabled: upTo !== null && companyKey !== '',
  });
}

/** Clearing changes invoice and bill balances, ledgers and vouchers, so every figure on screen is read again. */
function useBalanceMutation<V, R>(send: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: send, onSettled: () => queryClient.invalidateQueries() });
}

export const useWriteOffSmallBalances = () => useBalanceMutation((body: WriteOffSmallBalancesBody) => writeOffSmallBalances(body));
export const useMatchSmallBalance = () => useBalanceMutation((id: string) => matchSmallBalance(id));
export const useCancelSmallBalance = () => useBalanceMutation((v: { id: string; reason: string }) => cancelSmallBalance(v.id, v.reason));
