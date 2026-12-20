import { useMutation } from "@tanstack/react-query";

import { useInvalidateBanking } from "../../../entities/banking-document/index.js";
import {
  confirmAutoMatch,
  previewAutoMatch,
} from "../../../shared/api/banking.js";

/** The auto-match preview (`banking.edit`): proposes pairs and matches nothing. */
export function useAutoMatchPreview(bankAccountId: string) {
  return useMutation({
    mutationFn: (asOf: string) => previewAutoMatch(bankAccountId, asOf),
  });
}

/** Confirms exactly the previewed pairs (HANDOFF section 9.4): the count and token come from the preview. */
export function useAutoMatchConfirm(bankAccountId: string) {
  const invalidate = useInvalidateBanking();
  return useMutation({
    mutationFn: (input: { asOf: string; count: number; token: string }) =>
      confirmAutoMatch(bankAccountId, {
        asOf: input.asOf,
        confirmed: true,
        expected: { count: input.count, token: input.token },
      }),
    onSuccess: () => void invalidate(),
  });
}
