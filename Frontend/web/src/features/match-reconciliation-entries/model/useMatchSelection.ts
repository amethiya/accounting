import type { BookEntry, StatementLine } from "@books/shared";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";

import { useInvalidateBanking } from "../../../entities/banking-document/index.js";
import { createReconMatch } from "../../../shared/api/banking.js";
import {
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { compareMoney, subMoney, sumMoney } from "../../../shared/lib/money.js";
import { toast } from "../../../shared/ui/index.js";

export interface MatchSelection {
  books: readonly BookEntry[];
  lines: readonly StatementLine[];
  /** Σ selected book entries, signed (money in positive). */
  bookTotal: string;
  /** Σ selected statement lines, signed. */
  lineTotal: string;
  /** Σ books less Σ lines; zero when they agree. */
  gap: string;
  /** At least one book entry, at least one line and equal sums (T-1614 D4). */
  canMatch: boolean;
  /** Book entries only: a bank-date match (Q-BNK-16 A). */
  canSetDate: boolean;
  /** The earliest bank date the selected book entries allow: the latest of their dates. */
  minBankDate: string;
  busy: boolean;
  error: string | null;
  match: () => Promise<boolean>;
  setBankDate: (clearedOn: string) => Promise<boolean>;
}

/**
 * The reconcile controller of the two ticked lists (T-1614 D4). `match` sends the ticked book entries and lines (T-1607 #5, sums must be
 * equal); `setBankDate` sends the book entries alone with a date. Both clear the ticks through `onDone` on success; a refusal stays
 * as `error` and the ticks stay so the user can adjust them.
 */
export function useMatchSelection(
  bankAccountId: string,
  books: readonly BookEntry[],
  lines: readonly StatementLine[],
  onDone: () => void,
): MatchSelection {
  const { t } = useBankingTranslation();
  const invalidate = useInvalidateBanking();
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (body: {
      voucherIds: string[];
      txnIds: string[];
      clearedOn?: string;
    }) => createReconMatch(bankAccountId, body),
    onSuccess: () => void invalidate(),
  });

  const bookTotal = useMemo(() => sumMoney(books.map((b) => b.amount)), [books]);
  const lineTotal = useMemo(() => sumMoney(lines.map((l) => l.amount)), [lines]);
  const gap = subMoney(bookTotal, lineTotal);
  const canMatch =
    books.length > 0 && lines.length > 0 && compareMoney(bookTotal, lineTotal) === 0;
  const canSetDate = books.length > 0 && lines.length === 0;
  const minBankDate = useMemo(
    () => books.reduce((latest, b) => (b.date > latest ? b.date : latest), ""),
    [books],
  );

  const run = useCallback(
    async (clearedOn?: string): Promise<boolean> => {
      setError(null);
      try {
        await mutation.mutateAsync({
          voucherIds: books.map((b) => b.voucherId),
          txnIds: clearedOn ? [] : lines.map((l) => l.txnId),
          ...(clearedOn ? { clearedOn } : {}),
        });
        toast({
          tone: "success",
          title: clearedOn
            ? t("banking:reconciliation.toast.dated", { count: books.length })
            : t("banking:reconciliation.toast.matched", {
                count: books.length + lines.length,
              }),
        });
        onDone();
        return true;
      } catch (e) {
        setError(translateApiError(e));
        return false;
      }
    },
    [books, lines, mutation, onDone, t],
  );

  return {
    books,
    lines,
    bookTotal,
    lineTotal,
    gap,
    canMatch,
    canSetDate,
    minBankDate,
    busy: mutation.isPending,
    error,
    match: () => (canMatch ? run() : Promise.resolve(false)),
    setBankDate: (clearedOn) => (canSetDate ? run(clearedOn) : Promise.resolve(false)),
  };
}
