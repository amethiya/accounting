import type {
  BankingDocStatus,
  BankingInstrument,
  ReviewState,
} from "@books/shared";

import { isIsoDate } from "../../../shared/lib/dates.js";

/** What the status filter offers (a banking document's own status). Review states have their own filter. */
export const BANKING_STATUS_FILTERS = [
  "draft",
  "posted",
  "bounced",
  "discarded",
  "voided",
] as const satisfies readonly BankingDocStatus[];
export const BANKING_REVIEW_FILTERS = [
  "draft",
  "submitted",
  "returned",
  "approved",
  "posted",
  "discarded",
  "voided",
] as const satisfies readonly ReviewState[];
export const BANKING_INSTRUMENT_FILTERS = [
  "cash",
  "cheque",
  "bank_transfer",
  "upi",
  "card",
  "other",
] as const satisfies readonly BankingInstrument[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL filter keys of the list (`useListQueryParams` owns page, pageSize, search and sort). */
export const BANKING_FILTER_KEYS = [
  "status",
  "reviewState",
  "partyId",
  "cashBankLedgerId",
  "instrument",
  "onAccount",
  "dateFrom",
  "dateTo",
] as const;
export const BANKING_SORT_KEYS = ["date", "number", "amount"] as const;
export type BankingSortKey = (typeof BANKING_SORT_KEYS)[number];

const oneOf = <T extends string>(
  list: readonly T[],
  raw: string | undefined,
): T | undefined =>
  (list as readonly string[]).includes(raw ?? "") ? (raw as T) : undefined;

export const parseBankingStatus = (raw: string | undefined) =>
  oneOf(BANKING_STATUS_FILTERS, raw);
export const parseBankingReviewState = (raw: string | undefined) =>
  oneOf(BANKING_REVIEW_FILTERS, raw);
export const parseBankingInstrument = (raw: string | undefined) =>
  oneOf(BANKING_INSTRUMENT_FILTERS, raw);
export const parseBankingDate = (
  raw: string | undefined,
): string | undefined => (isIsoDate(raw) ? raw : undefined);
export const parseBankingId = (raw: string | undefined): string | undefined =>
  raw && UUID.test(raw) ? raw : undefined;
