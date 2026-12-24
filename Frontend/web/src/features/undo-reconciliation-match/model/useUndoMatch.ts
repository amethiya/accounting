import { useMutation } from "@tanstack/react-query";

import { useInvalidateBanking } from "../../../entities/banking-document/index.js";
import { undoReconMatch } from "../../../shared/api/banking.js";

/** Undoes a match (`banking.edit`): its entries and lines return to the unmatched lists. */
export function useUndoMatch(bankAccountId: string) {
  const invalidate = useInvalidateBanking();
  return useMutation({
    mutationFn: (matchId: string) => undoReconMatch(bankAccountId, matchId),
    onSuccess: () => void invalidate(),
  });
}
