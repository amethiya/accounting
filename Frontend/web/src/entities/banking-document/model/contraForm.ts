import type { BankingDocumentDetail, ContraBody } from "@books/shared";

import type { FormErrors } from "./form.js";
import { encodeFieldIssue } from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import {
  completeTypedAmount,
  isPositiveMoney,
} from "../../../shared/lib/money.js";

/** The modes a contra entry offers (T-1604 contra body). */
export type ContraInstrument = ContraBody["instrument"];
export type ContraSideKind = "cash" | "bank" | null;

/** What the money movement is, from the kinds of its two sides: used for the hint under the pickers (T-1613 D2). */
export type ContraMovement =
  "cashDeposit" | "cashWithdrawal" | "bankTransfer" | "cashToCash";

export interface ContraDraft {
  date: string;
  fromLedgerId: string;
  toLedgerId: string;
  amount: string;
  instrument: ContraInstrument;
  chequeNumber: string;
  chequeDate: string;
  chequeBank: string;
  instrumentReference: string;
  reference: string;
  narration: string;
}

const DECIMAL_2 = /^\d{1,16}(\.\d{1,2})?$/;
const CHEQUE_NUMBER = /^[0-9]{1,10}$/;

/** Cash in to a bank is a deposit, bank out to cash is a withdrawal, bank to bank is a transfer; null until both sides are picked. */
export function contraMovement(
  from: ContraSideKind,
  to: ContraSideKind,
): ContraMovement | null {
  if (!from || !to) return null;
  if (from === "cash" && to === "bank") return "cashDeposit";
  if (from === "bank" && to === "cash") return "cashWithdrawal";
  if (from === "bank" && to === "bank") return "bankTransfer";
  return "cashToCash";
}

/** The rules of the API: Cash needs a cash account on one side; Cheque needs a bank account in From (an issued cheque). */
export function contraInstrumentAllowed(
  instrument: ContraInstrument,
  from: ContraSideKind,
  to: ContraSideKind,
): boolean {
  if (instrument === "cash") return from === "cash" || to === "cash";
  if (instrument === "cheque") return from !== "cash";
  return true;
}

export const CONTRA_INSTRUMENTS = [
  "cash",
  "cheque",
  "bank_transfer",
  "other",
] as const satisfies readonly ContraInstrument[];

/** The mode a fresh pair of sides starts with: Cash when a side is cash, otherwise Bank transfer. */
export const defaultContraInstrument = (
  from: ContraSideKind,
  to: ContraSideKind,
): ContraInstrument =>
  from === "cash" || to === "cash" ? "cash" : "bank_transfer";

export function validateContra(
  draft: ContraDraft,
  sides: { from: ContraSideKind; to: ContraSideKind },
): { body: ContraBody | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!draft.date) errors["date"] = encodeFieldIssue({ code: "REQUIRED" });
  if (!draft.fromLedgerId)
    errors["fromLedgerId"] = encodeFieldIssue({ code: "REQUIRED" });
  if (!draft.toLedgerId)
    errors["toLedgerId"] = encodeFieldIssue({ code: "REQUIRED" });
  if (draft.fromLedgerId && draft.fromLedgerId === draft.toLedgerId)
    errors["toLedgerId"] = encodeFieldIssue({ code: "INVALID" });
  const amountText = completeTypedAmount(draft.amount);
  if (amountText === "")
    errors["amount"] = encodeFieldIssue({ code: "REQUIRED" });
  else if (!DECIMAL_2.test(amountText))
    errors["amount"] = encodeFieldIssue({ code: "MONEY_FORMAT_INVALID" });
  else if (!isPositiveMoney(amountText))
    errors["amount"] = encodeFieldIssue({
      code: "TOO_SMALL",
      params: { min: 0.01 },
    });
  if (!contraInstrumentAllowed(draft.instrument, sides.from, sides.to))
    errors["instrument"] = encodeFieldIssue({ code: "OPTION_INVALID" });
  if (draft.instrument === "cheque") {
    const number = draft.chequeNumber.trim();
    if (number === "")
      errors["cheque.number"] = encodeFieldIssue({ code: "REQUIRED" });
    else if (!CHEQUE_NUMBER.test(number))
      errors["cheque.number"] = encodeFieldIssue({ code: "DIGITS_ONLY" });
    if (!draft.chequeDate)
      errors["cheque.date"] = encodeFieldIssue({ code: "REQUIRED" });
    // Interim rule while Q-BNK-05 is open: a cheque dated after the document is refused here (mirrors the API).
    else if (draft.date && draft.chequeDate > draft.date)
      errors["cheque.date"] = encodeFieldIssue({
        code: "TOO_LARGE",
        params: { max: formatDate(draft.date) },
      });
  }
  if (Object.keys(errors).length > 0) return { body: null, errors };
  const body: ContraBody = {
    date: draft.date,
    fromLedgerId: draft.fromLedgerId,
    toLedgerId: draft.toLedgerId,
    amount: amountText,
    instrument: draft.instrument,
    ...(draft.instrument === "cheque"
      ? {
          cheque: {
            number: draft.chequeNumber.trim(),
            date: draft.chequeDate,
            ...(draft.chequeBank.trim()
              ? { bank: draft.chequeBank.trim() }
              : {}),
          },
        }
      : draft.instrumentReference.trim()
        ? { instrumentReference: draft.instrumentReference.trim() }
        : {}),
    ...(draft.reference.trim() ? { reference: draft.reference.trim() } : {}),
    ...(draft.narration.trim() ? { narration: draft.narration.trim() } : {}),
  };
  return { body, errors };
}

/** The form's starting state from a saved contra (edit and reviewer modes). From is the credited (cash/bank) side, To the debited one. */
export function contraDraftFromDocument(
  doc: BankingDocumentDetail,
): ContraDraft {
  const instrument = (CONTRA_INSTRUMENTS as readonly string[]).includes(
    doc.instrument,
  )
    ? (doc.instrument as ContraInstrument)
    : "other";
  return {
    date: doc.date,
    fromLedgerId: doc.cashBankLedger.id,
    toLedgerId: doc.contraTo?.id ?? "",
    amount: doc.amount,
    instrument,
    chequeNumber: doc.cheque?.number ?? "",
    chequeDate: doc.cheque?.date ?? "",
    chequeBank: doc.cheque?.bank ?? "",
    instrumentReference: doc.instrumentReference ?? "",
    reference: doc.reference ?? "",
    narration: doc.narration ?? "",
  };
}

const CONTRA_REASON_FIELD: Record<string, string> = {
  BANKING_CONTRA_LEDGERS_INVALID: "toLedgerId",
  BANKING_INSTRUMENT_INVALID: "instrument",
  BANKING_CHEQUE_NUMBER_USED: "cheque.number",
};

/** A server rejection onto the contra form's fields (a `same` or `not_cash_bank` ledger problem lands on To, an inactive one on the side it names). */
export function contraServerFormErrors(
  fieldIssues:
    | Record<
        string,
        Array<{
          code: string;
          params?: Record<string, string | number> | undefined;
        }>
      >
    | undefined,
  reason: string | undefined,
): FormErrors {
  const out: FormErrors = {};
  for (const [path, issues] of Object.entries(fieldIssues ?? {})) {
    const first = issues[0];
    if (first) out[path] = encodeFieldIssue(first);
  }
  const field = reason ? CONTRA_REASON_FIELD[reason] : undefined;
  if (field) out[field] = encodeFieldIssue({ code: "INVALID" });
  return out;
}
