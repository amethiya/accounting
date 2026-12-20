import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { bankingKeys, listCheques } from "../../../shared/api/banking.js";
import type { ChequeListParams } from "../../../shared/api/banking.js";
import { useCompanyKey } from "../../../shared/hooks/useCompanyKey.js";

/** A page of the cheque register with the per-status counts (`banking.view`). Keeps the previous page on screen while the next loads. */
export function useChequeRegister(params: ChequeListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.cheques(companyKey, params),
    queryFn: ({ signal }) => listCheques(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== "",
  });
}
