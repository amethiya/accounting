import type { OnAccountItem, OnAccountListResponse } from "@books/shared";

/** The company-wide practice-control fact the server sends with the on-account list (readable with `banking.view` alone). */
export type OnAccountPracticeControl = OnAccountListResponse["practiceControl"];

/** The posted-change gate matches by the money's side, as the server does (`settlementDocType`). */
const gateTypeOf = (item: OnAccountItem): "receipt" | "payment" =>
  item.kind === "banking_document"
    ? item.bankingDocType === "payment"
      ? "payment"
      : "receipt"
    : item.side === "credit"
      ? "receipt"
      : "payment";

/**
 * Whether matching is a posted change the viewer's side may not make (T-4213 AC5). The server decides (managing firm and
 * the side the viewer acts through) and sends the answer with the list, so it does not depend on `settings.view`.
 * Fail-closed: with no answer yet, matching is treated as controlled. `serverBlocked` adds a refusal seen on save.
 */
export function isOnAccountPracticeControlled(
  control: OnAccountPracticeControl | undefined,
  item: OnAccountItem | null,
  serverBlocked = false,
): boolean {
  if (serverBlocked) return true;
  if (!control) return true;
  if (!item) return control.receipt || control.payment;
  return control[gateTypeOf(item)];
}
