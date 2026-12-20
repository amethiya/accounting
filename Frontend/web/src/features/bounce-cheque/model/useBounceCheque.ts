import type { BounceChequeBody, BouncePreviewBody } from "@books/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  bounceCheque,
  previewChequeBounce,
} from "../../../shared/api/banking.js";

/** Previews a bounce: the reversing entry and the invoices or bills it reopens. Posts nothing. */
export function useBounceChequePreview() {
  return useMutation({
    mutationFn: ({
      documentId,
      body,
    }: {
      documentId: string;
      body: BouncePreviewBody;
    }) => previewChequeBounce(documentId, body),
  });
}

/** Confirms a bounce. It changes the books, so every banking view and the sales and purchase settlement views refresh. */
export function useBounceCheque() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      body,
    }: {
      documentId: string;
      body: BounceChequeBody;
    }) => bounceCheque(documentId, body),
    onSettled: () => void queryClient.invalidateQueries(),
  });
}
