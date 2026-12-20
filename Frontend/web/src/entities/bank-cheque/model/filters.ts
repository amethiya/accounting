import type { ChequeRegisterStatus } from "@books/shared";

import { isIsoDate } from "../../../shared/lib/dates.js";

/**
 * The status chips of the register, in the order PRD 4.5 reads them. `due` (a post-dated cheque whose date has come) is built on the
 * recommended option A of Q-BNK-05/06 (docs/big-decisions.md, T-1613).
 */
export const CHEQUE_STATUS_CHIPS = [
  "post_dated",
  "due",
  "pending",
  "presented",
  "cleared",
  "bounced",
  "cancelled",
] as const satisfies readonly ChequeRegisterStatus[];

export const CHEQUE_DIRECTIONS = ["received", "issued"] as const;
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number];

export const CHEQUE_FILTER_KEYS = [
  "direction",
  "status",
  "bankLedgerId",
  "partyId",
  "dateFrom",
  "dateTo",
] as const;
export const CHEQUE_SORT_KEYS = ["chequeDate", "amount", "number"] as const;
export type ChequeSortKey = (typeof CHEQUE_SORT_KEYS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const oneOf = <T extends string>(
  list: readonly T[],
  raw: string | undefined,
): T | undefined =>
  (list as readonly string[]).includes(raw ?? "") ? (raw as T) : undefined;

export const parseChequeDirection = (raw: string | undefined) =>
  oneOf(CHEQUE_DIRECTIONS, raw);
export const parseChequeStatus = (raw: string | undefined) =>
  oneOf(CHEQUE_STATUS_CHIPS, raw);
export const parseChequeDate = (raw: string | undefined): string | undefined =>
  isIsoDate(raw) ? raw : undefined;
export const parseChequeId = (raw: string | undefined): string | undefined =>
  raw && UUID.test(raw) ? raw : undefined;
