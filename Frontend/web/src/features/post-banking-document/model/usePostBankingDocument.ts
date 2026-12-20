import { useMutation } from "@tanstack/react-query";

import { useInvalidateBanking } from "../../../entities/banking-document/index.js";
import { postBankingDocument } from "../../../shared/api/banking.js";
import type { BankingKind } from "../../../shared/api/banking.js";

/** Posts a saved receipt or payment draft (`banking.approve`). The server numbers it, writes the voucher and settles the allocations. */
export function usePostBankingDocument() {
  const invalidate = useInvalidateBanking();
  return useMutation({
    mutationFn: ({
      kind,
      id,
      expectedVersion,
    }: {
      kind: BankingKind;
      id: string;
      expectedVersion: number;
    }) => postBankingDocument(kind, id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
