import { allocateOldestFirst } from "@books/shared";
import type {
  AllocationTargetType,
  BankingDocumentDetail,
  BankingInstrument,
  OpenItem,
} from "@books/shared";

import type { BankingWriteBody } from "../../../shared/api/banking.js";
import { encodeFieldIssue } from "../../../shared/i18n/index.js";
import {
  absMoney,
  cellAmount,
  compareMoney,
  completeTypedAmount,
  formatMoney,
  isPositiveMoney,
  normalizeDecimalInput,
  subMoney,
  sumMoney,
} from "../../../shared/lib/money.js";

/** The party or ledger the money comes from or goes to, as the form carries it. */
export type BankingCounterpartyValue =
  | {
      kind: "party";
      id: string;
      name: string;
      gstin: string | null;
      type: string | null;
    }
  | { kind: "ledger"; id: string; name: string };

/** Allocation amounts the user typed, keyed by `<targetType>:<targetId>`. */
export type AllocationAmounts = Record<string, string>;

export const allocationKey = (
  targetType: AllocationTargetType,
  targetId: string,
): string => `${targetType}:${targetId}`;

export interface BankingDraft {
  date: string;
  cashBankLedgerId: string;
  counterparty: BankingCounterpartyValue | null;
  amount: string;
  instrument: BankingInstrument;
  chequeNumber: string;
  chequeDate: string;
  chequeBank: string;
  instrumentReference: string;
  reference: string;
  narration: string;
  allocations: AllocationAmounts;
}

export type FormErrors = Record<string, string>;

const DECIMAL_2 = /^\d{1,16}(\.\d{1,2})?$/;
const CHEQUE_NUMBER = /^[0-9]{1,10}$/;

/** The typed text as a canonical amount, or `null` while it is not a valid money value. */
export function typedAmount(raw: string): string | null {
  const normalised = normalizeDecimalInput(completeTypedAmount(raw), 2);
  return normalised === null || normalised.startsWith("-") ? null : normalised;
}

/** What a field counts as for live totals: the amount, or 0.00 while empty or half-typed. */
export const liveAmount = (raw: string): string => cellAmount(raw);

/** Allocations with an amount above zero, in a stable order (the order the server numbers them). */
export function filledAllocationKeys(
  allocations: AllocationAmounts,
  openItems: readonly OpenItem[],
): string[] {
  const order = openItems.map((i) => allocationKey(i.targetType, i.targetId));
  const known = order.filter((k) =>
    isPositiveMoney(liveAmount(allocations[k] ?? "")),
  );
  const extra = Object.keys(allocations).filter(
    (k) =>
      !order.includes(k) && isPositiveMoney(liveAmount(allocations[k] ?? "")),
  );
  return [...known, ...extra];
}

export const allocatedTotal = (allocations: AllocationAmounts): string =>
  sumMoney(Object.values(allocations).map(liveAmount));

/** Amount less allocations, never below zero in the display (an over-allocation is a form error, shown separately). */
export function onAccountOf(
  amount: string,
  allocations: AllocationAmounts,
): string {
  const left = subMoney(liveAmount(amount), allocatedTotal(allocations));
  return left.startsWith("-") ? "0.00" : left;
}

/** `Allocate oldest first` over the open items, from the shared compute (one implementation for the API and the web). */
export function oldestFirst(
  amount: string,
  openItems: readonly OpenItem[],
): AllocationAmounts {
  const result = allocateOldestFirst(liveAmount(amount), openItems);
  const out: AllocationAmounts = {};
  for (const a of result.allocations)
    out[allocationKey(a.targetType, a.targetId)] = a.amount;
  return out;
}

/** The cash ledgers allow Cash only; a bank ledger allows every mode but Cash is also offered (T-1611 D4: Cash only when the ledger is cash). */
export function instrumentsFor(
  ledgerKind: "cash" | "bank" | null,
): readonly BankingInstrument[] {
  if (ledgerKind === "cash") return ["cash"];
  if (ledgerKind === "bank")
    return ["cheque", "bank_transfer", "upi", "card", "other"];
  return ["cash", "cheque", "bank_transfer", "upi", "card", "other"];
}

/** True when the cheque is dated after the document: it cannot be posted yet (T-1611 D5, Q-BNK-05 A). */
export const isPostDated = (
  instrument: BankingInstrument,
  chequeDate: string,
  date: string,
): boolean =>
  instrument === "cheque" &&
  chequeDate !== "" &&
  date !== "" &&
  chequeDate > date;

export interface BankingDraftContext {
  ledgerKind: "cash" | "bank" | null;
  /** The party's open items (empty for a ledger counterparty). Used for the per-row balance check. */
  openItems: readonly OpenItem[];
}

/** Client-side checks before a save; the server stays authoritative. Field paths: `date`, `cashBankLedgerId`, `counterparty`, `amount`, `cheque.number`, `alloc.<key>`. */
export function validateBanking(
  draft: BankingDraft,
  ctx: BankingDraftContext,
): { body: BankingWriteBody | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!draft.date) errors["date"] = encodeFieldIssue({ code: "REQUIRED" });
  if (!draft.cashBankLedgerId)
    errors["cashBankLedgerId"] = encodeFieldIssue({ code: "REQUIRED" });
  if (!draft.counterparty)
    errors["counterparty"] = encodeFieldIssue({ code: "REQUIRED" });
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
  if (
    ctx.ledgerKind &&
    !instrumentsFor(ctx.ledgerKind).includes(draft.instrument)
  )
    errors["instrument"] = encodeFieldIssue({ code: "OPTION_INVALID" });
  if (draft.instrument === "cheque") {
    const number = draft.chequeNumber.trim();
    if (number === "")
      errors["cheque.number"] = encodeFieldIssue({ code: "REQUIRED" });
    else if (!CHEQUE_NUMBER.test(number))
      errors["cheque.number"] = encodeFieldIssue({ code: "DIGITS_ONLY" });
    if (!draft.chequeDate)
      errors["cheque.date"] = encodeFieldIssue({ code: "REQUIRED" });
  }
  const isParty = draft.counterparty?.kind === "party";
  const keys = isParty
    ? filledAllocationKeys(draft.allocations, ctx.openItems)
    : [];
  for (const key of keys) {
    const text = completeTypedAmount(draft.allocations[key] ?? "");
    const item = ctx.openItems.find(
      (i) => allocationKey(i.targetType, i.targetId) === key,
    );
    if (!DECIMAL_2.test(text))
      errors[`alloc.${key}`] = encodeFieldIssue({
        code: "MONEY_FORMAT_INVALID",
      });
    // An allocation above the row's balance is a field error before saving (T-1611 D4); a refund row's balance is its credit, in magnitude.
    else if (item && compareMoney(text, absMoney(item.balance)) === 1)
      errors[`alloc.${key}`] = encodeFieldIssue({
        code: "TOO_LARGE",
        params: { max: formatMoney(absMoney(item.balance)) },
      });
  }
  if (
    isParty &&
    DECIMAL_2.test(amountText) &&
    compareMoney(allocatedTotal(draft.allocations), amountText) === 1
  )
    errors["allocations"] = encodeFieldIssue({
      code: "TOO_LARGE",
      params: { max: formatMoney(amountText) },
    });
  if (Object.keys(errors).length > 0 || !draft.counterparty)
    return { body: null, errors };

  const cp = draft.counterparty;
  const body: BankingWriteBody = {
    date: draft.date,
    cashBankLedgerId: draft.cashBankLedgerId,
    counterparty:
      cp.kind === "party"
        ? { kind: "party", partyId: cp.id }
        : { kind: "ledger", ledgerId: cp.id },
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
    ...(isParty
      ? {
          allocations: keys.map((key) => {
            const [targetType, targetId] = key.split(":") as [
              AllocationTargetType,
              string,
            ];
            return {
              targetType,
              targetId,
              amount: completeTypedAmount(draft.allocations[key] ?? ""),
            };
          }),
        }
      : {}),
  };
  return { body, errors };
}

/** The form's starting state from a saved document (edit and reviewer modes). */
export function draftFromDocument(doc: BankingDocumentDetail): BankingDraft {
  const allocations: AllocationAmounts = {};
  for (const a of doc.allocations)
    allocations[allocationKey(a.targetType, a.targetId)] = a.amount;
  const cp = doc.counterparty;
  return {
    date: doc.date,
    cashBankLedgerId: doc.cashBankLedger.id,
    counterparty: cp
      ? cp.kind === "party"
        ? { kind: "party", id: cp.id, name: cp.name, gstin: null, type: null }
        : { kind: "ledger", id: cp.id, name: cp.name }
      : null,
    amount: doc.amount,
    instrument: doc.instrument,
    chequeNumber: doc.cheque?.number ?? "",
    chequeDate: doc.cheque?.date ?? "",
    chequeBank: doc.cheque?.bank ?? "",
    instrumentReference: doc.instrumentReference ?? "",
    reference: doc.reference ?? "",
    narration: doc.narration ?? "",
    allocations,
  };
}

/** Reasons that point at one allocation row (the server's `lineNo` is the 1-based position in the sent allocations). */
const ALLOCATION_ROW_REASONS = new Set([
  "BANKING_ALLOCATION_TARGET_INVALID",
  "BANKING_ALLOCATION_EXCEEDS_BALANCE",
]);
const HEADER_REASON_FIELD: Record<string, string> = {
  BANKING_CASH_BANK_LEDGER_INVALID: "cashBankLedgerId",
  BANKING_COUNTERPARTY_INVALID: "counterparty",
  BANKING_PARTY_INVALID: "counterparty",
  BANKING_INSTRUMENT_INVALID: "instrument",
  BANKING_CHEQUE_NUMBER_USED: "cheque.number",
  BANKING_ALLOCATION_EXCEEDS_AMOUNT: "allocations",
};

/** Maps a server rejection onto form fields: `fieldIssues` by path (`allocations.0.amount` becomes the row), reasons onto their field or row. */
export function bankingServerFormErrors(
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
  params: Record<string, string | number> | undefined,
  sentKeys: readonly string[],
): FormErrors {
  const out: FormErrors = {};
  for (const [path, issues] of Object.entries(fieldIssues ?? {})) {
    const first = issues[0];
    if (!first) continue;
    const m = /^allocations\.(\d+)\.(.+)$/.exec(path);
    const key = m ? sentKeys[Number(m[1])] : undefined;
    if (m && key) out[`alloc.${key}`] = encodeFieldIssue(first);
    else if (path.startsWith("cheque.")) out[path] = encodeFieldIssue(first);
    else if (path.startsWith("counterparty"))
      out["counterparty"] = encodeFieldIssue(first);
    else out[path] = encodeFieldIssue(first);
  }
  const lineNo =
    typeof params?.["lineNo"] === "number"
      ? params["lineNo"]
      : Number(params?.["lineNo"]);
  const rowKey =
    Number.isInteger(lineNo) && lineNo >= 1 ? sentKeys[lineNo - 1] : undefined;
  if (reason && ALLOCATION_ROW_REASONS.has(reason) && rowKey)
    out[`alloc.${rowKey}`] = encodeFieldIssue({ code: "INVALID" });
  const header = reason ? HEADER_REASON_FIELD[reason] : undefined;
  if (header) out[header] = encodeFieldIssue({ code: "INVALID" });
  return out;
}
