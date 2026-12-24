import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  bankingKeys,
  markChequePresented,
} from "../../../shared/api/banking.js";
import { useCompanyKey } from "../../../shared/hooks/useCompanyKey.js";

/** Marks a cheque presented on a date, or clears the mark (`presentedOn: null`). Not a books change: only the register and the document views refresh. */
export function useMarkChequePresented() {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: ({
      documentId,
      expectedVersion,
      presentedOn,
    }: {
      documentId: string;
      expectedVersion: number;
      presentedOn: string | null;
    }) => markChequePresented(documentId, expectedVersion, presentedOn),
    onSettled: () =>
      void queryClient.invalidateQueries({
        queryKey: bankingKeys.company(companyKey),
      }),
  });
}
