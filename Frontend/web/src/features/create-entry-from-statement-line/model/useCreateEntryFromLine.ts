import type { StatementLineEntryBody } from "@books/shared";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";

import { useInvalidateBanking } from "../../../entities/banking-document/index.js";
import { createEntryFromStatementLine } from "../../../shared/api/banking.js";
import type { BankingWrite } from "../../../shared/api/banking.js";
import { newIdempotencyKey } from "../../../shared/lib/idempotency.js";

/**
 * Saves a draft receipt or payment from a bank line (`banking.create`, T-1607 #8). The idempotency key is per line and per sheet opening, so a
 * double click or a retry after a lost answer never makes a second draft; a changed body gets a new key.
 */
export function useCreateEntryFromLine(bankAccountId: string, txnId: string) {
  const invalidate = useInvalidateBanking();
  const key = useRef<{ body: string; key: string } | null>(null);
  return useMutation<BankingWrite, Error, StatementLineEntryBody>({
    mutationFn: (body) => {
      const serialised = JSON.stringify(body);
      if (key.current?.body !== serialised)
        key.current = { body: serialised, key: newIdempotencyKey() };
      return createEntryFromStatementLine(
        bankAccountId,
        txnId,
        body,
        key.current.key,
      );
    },
    onSuccess: () => void invalidate(),
  });
}
