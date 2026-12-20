import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";

import {
  bankingKeys,
  getVoucherSettlements,
  listOnAccount,
} from "../../../shared/api/banking.js";
import type { OnAccountListParams } from "../../../shared/api/banking.js";
import { useCompanyKey } from "../../../shared/hooks/useCompanyKey.js";

/** A page of on-account items with the unmatched totals (`banking.view`). Keeps the previous page on screen while the next loads. */
export function useOnAccountList(params: OnAccountListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.onAccount(companyKey, params),
    queryFn: ({ signal }) => listOnAccount(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== "",
  });
}

/** One voucher's matches and concurrency token. Never cached: a stale token is a 409 on save. A `null` id disables the query. */
export function useVoucherSettlements(voucherId: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.onAccountVoucher(companyKey, voucherId ?? ""),
    queryFn: ({ signal }) => getVoucherSettlements(voucherId as string, signal),
    enabled: voucherId !== null && companyKey !== "",
    staleTime: 0,
    gcTime: 0,
  });
}

/** Drops the on-account list and one voucher's detail (the rest of the Banking family is the caller's `useInvalidateBanking`). */
export function useRefreshVoucherSettlements(): (
  voucherId: string,
) => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useCallback(
    async (voucherId: string) => {
      await queryClient.invalidateQueries({
        queryKey: bankingKeys.onAccountVoucher(companyKey, voucherId),
      });
    },
    [queryClient, companyKey],
  );
}
