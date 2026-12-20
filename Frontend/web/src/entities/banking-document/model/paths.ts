import type { BankingKind } from "../../../shared/api/banking.js";

/** Where the Banking screens live (T-1611 D1). `/banking` lands on Receipts; T-1613 and T-1614 add their tabs. */
export const BANKING_PATH = "/banking";
export const BANKING_RECEIPTS_PATH = "/banking/receipts";
export const BANKING_PAYMENTS_PATH = "/banking/payments";

export const BANKING_CONTRAS_PATH = "/banking/contras";
export const BANKING_CHEQUES_PATH = "/banking/cheques";

export const bankingListPath = (kind: BankingKind): string =>
  kind === "payments"
    ? BANKING_PAYMENTS_PATH
    : kind === "contras"
      ? BANKING_CONTRAS_PATH
      : BANKING_RECEIPTS_PATH;
export const newBankingPath = (kind: BankingKind): string =>
  `${bankingListPath(kind)}/new`;
export const bankingDocumentPath = (kind: BankingKind, id: string): string =>
  `${bankingListPath(kind)}/${id}`;

/** The review screens' document type of a banking kind (T-1605: `receipt`, `payment`, `contra`). */
export const bankingReviewType = (
  kind: BankingKind,
): "receipt" | "payment" | "contra" =>
  kind === "payments" ? "payment" : kind === "contras" ? "contra" : "receipt";

/** The register's "Open to post" and document links: the banking document of a cheque row, by its type. */
export const chequeDocumentPath = (
  docType: "receipt" | "payment" | "contra",
  id: string,
): string =>
  bankingDocumentPath(
    docType === "payment"
      ? "payments"
      : docType === "contra"
        ? "contras"
        : "receipts",
    id,
  );

/** The documents a payment can be recorded against from their own page (T-1612 D3). */
export type RecordTargetType = "sales_invoice" | "purchase_bill" | "expense";

/**
 * Where "Record receipt/payment" goes for a document: New receipt or New payment with the party and the target preselected
 * (the entry form allocates the target's full balance). The direction follows the balance: an invoice owing money is a
 * receipt, one in credit is a refund paid out; a bill or expense is the mirror. `refund` is true for the refund direction.
 */
export function recordPaymentTarget(
  targetType: RecordTargetType,
  partyId: string,
  targetId: string,
  balance: string,
): { path: string; refund: boolean } {
  const negative = balance.startsWith("-");
  const receipts = targetType === "sales_invoice" ? !negative : negative;
  const kind: BankingKind = receipts ? "receipts" : "payments";
  const query = new URLSearchParams({
    partyId,
    allocate: `${targetType}:${targetId}`,
  });
  return {
    path: `${newBankingPath(kind)}?${query.toString()}`,
    refund: negative,
  };
}
