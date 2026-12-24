import type {
  AllocationTargetType,
  OnAccountItem,
  OnAccountOrigin,
  OpenItem,
  VoucherSettlementLine,
} from "@books/shared";

import { subMoney, sumMoney } from "../../../shared/lib/money.js";

/** The open-items direction a side behaves as: money received (credit) is a receipt, money paid (debit) a payment. */
export const directionOfSide = (
  side: OnAccountItem["side"],
): "receipt" | "payment" => (side === "credit" ? "receipt" : "payment");

export const ON_ACCOUNT_ORIGINS = [
  "statement",
  "manual",
  "banking",
] as const satisfies readonly OnAccountOrigin[];

export function parseOnAccountSide(
  raw: string | undefined,
): OnAccountItem["side"] | null {
  return raw === "credit" || raw === "debit" ? raw : null;
}

export function parseOnAccountOrigin(
  raw: string | undefined,
): OnAccountOrigin | null {
  return (ON_ACCOUNT_ORIGINS as readonly string[]).includes(raw ?? "")
    ? (raw as OnAccountOrigin)
    : null;
}

/** URL filter keys of the page (`useListQueryParams` owns page, pageSize, search and sort). */
export const ON_ACCOUNT_FILTER_KEYS = [
  "partyId",
  "side",
  "origin",
  "dateFrom",
  "dateTo",
  "showMatched",
] as const;

/**
 * The open items the drawer offers, with this voucher's own matches put back to what they were before it (the server holds a
 * target's balance net of the matches already made, so a matched row would otherwise look smaller than it is). A refund row
 * goes the other way. A target that has dropped out of the open list (fully matched by this voucher) is rebuilt from the match.
 */
export function rowsWithOwnMatches(
  open: readonly OpenItem[],
  own: readonly VoucherSettlementLine[],
): OpenItem[] {
  const owned = (o: { targetType: AllocationTargetType; targetId: string }) =>
    own.some((m) => m.targetType === o.targetType && m.targetId === o.targetId);
  const rest = open.filter((o) => !owned(o));
  const restored: OpenItem[] = own.map((m) => {
    const found = open.find(
      (o) => o.targetType === m.targetType && o.targetId === m.targetId,
    );
    const base = found ? found.balance : (m.balanceBefore ?? "0.00");
    const before = found
      ? m.effect === "refund"
        ? subMoney(base, m.amount)
        : sumMoney([base, m.amount])
      : (m.balanceBefore ?? m.amount);
    return {
      targetType: m.targetType,
      targetId: m.targetId,
      number: m.number,
      date: m.date,
      dueDate: found?.dueDate ?? null,
      overdueDays: found?.overdueDays ?? 0,
      partyAmount: found?.partyAmount ?? before,
      adjustments: found?.adjustments ?? "0.00",
      settled: found?.settled ?? "0.00",
      refunded: found?.refunded ?? "0.00",
      balance: before,
      pendingAllocated: found?.pendingAllocated ?? "0.00",
      status: found?.status ?? "unpaid",
      effect: m.effect,
    };
  });
  return [...restored, ...rest].sort((x, y) =>
    x.date === y.date
      ? x.number.localeCompare(y.number, "en", { numeric: true })
      : x.date < y.date
        ? -1
        : 1,
  );
}
