import { useQuery } from "@tanstack/react-query";

import {
  bankingKeys,
  getReconWorkspace,
  listReconAccounts,
} from "../../../shared/api/banking.js";
import { useCompanyKey } from "../../../shared/hooks/useCompanyKey.js";

/** The bank accounts with their unreconciled counts (`banking.view`). */
export function useReconAccounts() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.reconAccounts(companyKey),
    queryFn: ({ signal }) => listReconAccounts(signal),
    enabled: companyKey !== "",
    staleTime: 0,
  });
}

/** The workspace of one bank account as of a date (`banking.view`). */
export function useReconWorkspace(bankAccountId: string, asOf: string) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.reconWorkspace(companyKey, bankAccountId, asOf),
    queryFn: ({ signal }) => getReconWorkspace(bankAccountId, asOf, signal),
    enabled: companyKey !== "" && bankAccountId !== "",
    staleTime: 0,
  });
}
