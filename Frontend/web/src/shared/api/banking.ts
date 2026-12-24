import {
  autoMatchResponse,
  bankingDefaultsView,
  brsStatement,
  reconAccountsResponse,
  reconMatch,
  reconProposalResponse,
  reconWorkspace,
  bounceChequePreviewResponse,
  bounceChequeResponse,
  chequeListResponse,
  chequeRegisterRow,
  bankingDocumentDetail,
  bankingListResponse,
  bankingWriteResponse,
  onAccountListResponse,
  openItemsResponse,
  salesOpenInvoicesResponse,
  voucherSettlementDetail,
  salesReceiptDefaultsView,
  settlementsResponse,
  smallBalanceResult,
  smallBalancesResponse,
  writeOffSmallBalancesResult,
} from "@books/shared";
import type {
  AutoMatchBody,
  BrsStatement,
  ManualMatchBody,
  ReconAccountRow,
  ReconMatch,
  ReconProposalResponse,
  ReconWorkspace,
  StatementLineEntryBody,
  BounceChequeBody,
  BounceChequePreviewResponse,
  BounceChequeResponse,
  BouncePreviewBody,
  BankingDefaultsView,
  ChequeListQuery,
  ChequeListResponse,
  ChequeRegisterStatus,
  ChequeRegisterRow,
  ContraBody,
  BankingDocumentDetail,
  BankingDocumentSummary,
  BankingIssue,
  BankingListQuery,
  OnAccountListQuery,
  OnAccountListResponse,
  OpenItemsResponse,
  Paginated,
  PutVoucherSettlementsBody,
  VoucherSettlementDetail,
  ReceiptPaymentBody,
  SalesOpenInvoicesResponse,
  SalesReceiptDefaultsView,
  SettlementView,
  SmallBalanceSide,
  SmallBalanceWriteOff,
  SmallBalancesResponse,
  WriteOffSmallBalancesBody,
  WriteOffSmallBalancesResult,
} from "@books/shared";
import type { z } from "zod";

import { buildAccountingQuery } from "./accounting.js";
import { apiFetch } from "./client.js";

/**
 * Typed calls for Banking receipts and payments (T-1611; T-1603 #1-#9 and T-1602 #1). T-1612 to T-1614 append here.
 * Shapes are the shared Zod schemas' inferred types, checked against them in dev builds only. Money is a decimal STRING
 * and stays one. The company is the session's active company (`X-Company-Id`), or the review screen's client through
 * the optional `companyId` of a call (HANDOFF section 9.8).
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(
  schema: S,
  raw: unknown,
  what: string,
): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success)
      throw new Error(
        `shared/api/banking.ts: ${what} did not match the shared schema: ${result.error.message}`,
      );
  }
  return raw as z.infer<S>;
}

const forCompany = (companyId: string | undefined): { companyId?: string } =>
  companyId ? { companyId } : {};

export type BankingKind = "receipts" | "payments" | "contras";
export const bankingKindOf = (
  docType: "receipt" | "payment" | "contra",
): BankingKind =>
  docType === "payment"
    ? "payments"
    : docType === "contra"
      ? "contras"
      : "receipts";

/** `ledgerId` is the contra list's filter (either side, T-1604 #1); the others are the receipts and payments list's. */
export type BankingListParams = Partial<
  Omit<BankingListQuery, "page" | "pageSize">
> & {
  page?: number | undefined;
  pageSize?: number | undefined;
  ledgerId?: string | undefined;
};

/** A write's answer: the saved document plus the warnings the server computed. */
export interface BankingWrite {
  document: BankingDocumentDetail;
  warnings: BankingIssue[];
}

/** The body the entry form builds: inputs only; the server computes every amount. */
export type BankingWriteBody = ReceiptPaymentBody | ContraBody;

export const bankingKeys = {
  all: ["banking"] as const,
  company: (companyKey: string) => ["banking", companyKey] as const,
  defaults: (companyKey: string) =>
    ["banking", companyKey, "defaults"] as const,
  list: (companyKey: string, kind: BankingKind, params: object) =>
    ["banking", companyKey, "list", kind, params] as const,
  detail: (companyKey: string, kind: BankingKind, id: string) =>
    ["banking", companyKey, "detail", kind, id] as const,
  openItems: (companyKey: string, params: object) =>
    ["banking", companyKey, "open-items", params] as const,
  cheques: (companyKey: string, params: object) =>
    ["banking", companyKey, "cheques", params] as const,
  salesReceiptDefaults: (companyKey: string) =>
    ["banking", companyKey, "invoice-receipts", "defaults"] as const,
  salesOpenInvoices: (companyKey: string, partyId: string) =>
    ["banking", companyKey, "invoice-receipts", "open-invoices", partyId] as const,
  salesReceipts: (companyKey: string, params: object) =>
    ["banking", companyKey, "invoice-receipts", "list", params] as const,
  reconAccounts: (companyKey: string) =>
    ["banking", companyKey, "recon", "accounts"] as const,
  reconWorkspace: (companyKey: string, bankAccountId: string, asOf: string) =>
    ["banking", companyKey, "recon", "workspace", bankAccountId, asOf] as const,
  onAccount: (companyKey: string, params: object) =>
    ["banking", companyKey, "on-account", "list", params] as const,
  onAccountVoucher: (companyKey: string, voucherId: string) =>
    ["banking", companyKey, "on-account", "voucher", voucherId] as const,
  smallBalances: (companyKey: string, side: SmallBalanceSide, upTo: string) =>
    ["banking", companyKey, "small-balances", side, upTo] as const,
  settlements: (
    companyKey: string,
    targetType: SettlementTargetType,
    ids: readonly string[],
  ) => ["banking", companyKey, "settlements", targetType, ids] as const,
};

const path = (kind: BankingKind, id?: string, action?: string): string =>
  `/banking/${kind}${id ? `/${encodeURIComponent(id)}` : ""}${action ? `/${action}` : ""}`;

export async function getBankingDefaults(
  signal?: AbortSignal,
  companyId?: string,
): Promise<BankingDefaultsView> {
  const raw = await apiFetch<unknown>("/banking/defaults", {
    signal,
    ...forCompany(companyId),
  });
  return checked(bankingDefaultsView, raw, "GET /banking/defaults");
}

export async function listBankingDocuments(
  kind: BankingKind,
  params: BankingListParams,
  signal?: AbortSignal,
): Promise<Paginated<BankingDocumentSummary>> {
  const url = `${path(kind)}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(
    bankingListResponse,
    raw,
    `GET ${url}`,
  ) as Paginated<BankingDocumentSummary>;
}

export async function getBankingDocument(
  kind: BankingKind,
  id: string,
  signal?: AbortSignal,
  companyId?: string,
): Promise<BankingDocumentDetail> {
  const raw = await apiFetch<unknown>(path(kind, id), {
    signal,
    ...forCompany(companyId),
  });
  return checked(bankingDocumentDetail, raw, `GET ${path(kind, id)}`);
}

export async function createBankingDocument(
  kind: BankingKind,
  body: BankingWriteBody,
  idempotencyKey?: string,
): Promise<BankingWrite> {
  const raw = await apiFetch<unknown>(path(kind), {
    method: "POST",
    body: { ...body, post: false },
    ...(idempotencyKey
      ? { headers: { "Idempotency-Key": idempotencyKey } }
      : {}),
  });
  return checked(
    bankingWriteResponse,
    raw,
    `POST ${path(kind)}`,
  ) as BankingWrite;
}

export async function updateBankingDocument(
  kind: BankingKind,
  id: string,
  body: BankingWriteBody,
  expectedVersion: number,
  companyId?: string,
): Promise<BankingWrite> {
  const raw = await apiFetch<unknown>(path(kind, id), {
    method: "PUT",
    body: { ...body, expectedVersion },
    ...forCompany(companyId),
  });
  return checked(
    bankingWriteResponse,
    raw,
    `PUT ${path(kind, id)}`,
  ) as BankingWrite;
}

/** Posts a saved draft. `confirmed: true` is the explicit confirmation (HANDOFF section 9.4). */
export async function postBankingDocument(
  kind: BankingKind,
  id: string,
  expectedVersion: number,
): Promise<BankingWrite> {
  const raw = await apiFetch<unknown>(path(kind, id, "post"), {
    method: "POST",
    body: { expectedVersion, confirmed: true },
  });
  return checked(
    bankingWriteResponse,
    raw,
    `POST ${path(kind, id, "post")}`,
  ) as BankingWrite;
}

export async function discardBankingDocument(
  kind: BankingKind,
  id: string,
  expectedVersion: number,
): Promise<BankingDocumentDetail> {
  const raw = await apiFetch<{ document: BankingDocumentDetail }>(
    path(kind, id, "discard"),
    { method: "POST", body: { expectedVersion } },
  );
  return raw.document;
}

export async function voidBankingDocument(
  kind: BankingKind,
  id: string,
  expectedVersion: number,
  reason: string,
): Promise<BankingWrite> {
  const raw = await apiFetch<unknown>(path(kind, id, "void"), {
    method: "POST",
    body: { expectedVersion, reason },
  });
  return checked(
    bankingWriteResponse,
    raw,
    `POST ${path(kind, id, "void")}`,
  ) as BankingWrite;
}

export async function reallocateBankingDocument(
  kind: BankingKind,
  id: string,
  expectedVersion: number,
  allocations: ReadonlyArray<{
    targetType: "sales_invoice" | "purchase_bill" | "expense";
    targetId: string;
    amount: string;
  }>,
): Promise<BankingWrite> {
  const raw = await apiFetch<unknown>(path(kind, id, "allocations"), {
    method: "PUT",
    body: { expectedVersion, allocations: [...allocations] },
  });
  return checked(
    bankingWriteResponse,
    raw,
    `PUT ${path(kind, id, "allocations")}`,
  ) as BankingWrite;
}

export interface OpenItemsParams {
  partyId: string;
  direction?: "receipt" | "payment" | undefined;
  excludeDocumentId?: string | undefined;
}

export async function getOpenItems(
  params: OpenItemsParams,
  signal?: AbortSignal,
  companyId?: string,
): Promise<OpenItemsResponse> {
  const url = `/banking/open-items${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, {
    signal,
    ...forCompany(companyId),
  });
  return checked(openItemsResponse, raw, `GET ${url}`);
}

/** The documents a settlement call reads: each route is held by the target module's own view key (T-1602 #2 to #4). */
export type SettlementTargetType =
  "sales_invoice" | "purchase_bill" | "expense";

const SETTLEMENT_PATH: Record<SettlementTargetType, string> = {
  sales_invoice: "/banking/settlements/sales-invoices",
  purchase_bill: "/banking/settlements/purchase-bills",
  expense: "/banking/settlements/expenses",
};

/** What was settled against the given documents (1 to 100 ids). Unknown ids are simply absent from the answer. */
export async function getSettlements(
  targetType: SettlementTargetType,
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<SettlementView[]> {
  const url = `${SETTLEMENT_PATH[targetType]}?ids=${ids.map(encodeURIComponent).join(",")}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(settlementsResponse, raw, `GET ${SETTLEMENT_PATH[targetType]}`)
    .items;
}

export type ChequeListParams = Partial<
  Omit<ChequeListQuery, "page" | "pageSize" | "status">
> & {
  page?: number | undefined;
  pageSize?: number | undefined;
  status?: ChequeRegisterStatus | undefined;
};

/** The cheque register (T-1606 #1, `banking.view`): a page of rows plus the per-status counts under the other filters (the status filter itself is not applied to the counts). */
export async function listCheques(
  params: ChequeListParams,
  signal?: AbortSignal,
): Promise<ChequeListResponse> {
  const url = `/banking/cheques${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(chequeListResponse, raw, `GET ${url}`) as ChequeListResponse;
}
/** Marks a pending cheque presented on a date, or clears it with `presentedOn: null` (T-1606 #2, `banking.edit`). */
export async function markChequePresented(
  documentId: string,
  expectedVersion: number,
  presentedOn: string | null,
): Promise<ChequeRegisterRow> {
  const url = `/banking/cheques/${encodeURIComponent(documentId)}/presented`;
  const raw = await apiFetch<{ cheque: unknown }>(url, {
    method: "POST",
    body: { expectedVersion, presentedOn },
  });
  return checked(chequeRegisterRow, raw.cheque, `POST ${url}`);
}

/** What a bounce would post and which invoices or bills it reopens (T-1606 #3, `banking.approve`). Posts nothing. */
export async function previewChequeBounce(
  documentId: string,
  body: BouncePreviewBody,
  companyId?: string,
): Promise<BounceChequePreviewResponse> {
  const url = `/banking/cheques/${encodeURIComponent(documentId)}/bounce/preview`;
  const raw = await apiFetch<unknown>(url, {
    method: "POST",
    body,
    ...(companyId ? { companyId } : {}),
  });
  return checked(
    bounceChequePreviewResponse,
    raw,
    `POST ${url}`,
  ) as BounceChequePreviewResponse;
}

/** Records the bounce and posts its reversing entry (T-1606 #4, `banking.approve`); `confirmed` must be true (HANDOFF section 9.4). */
export async function bounceCheque(
  documentId: string,
  body: BounceChequeBody,
): Promise<BounceChequeResponse> {
  const url = `/banking/cheques/${encodeURIComponent(documentId)}/bounce`;
  const raw = await apiFetch<unknown>(url, { method: "POST", body });
  return checked(
    bounceChequeResponse,
    raw,
    `POST ${url}`,
  ) as BounceChequeResponse;
}

// ------------------------------------------------------------------ Sales User receipts (T-1603 #10 to #14, T-1612 D4)

/** The body of the Sales User's receipt: the receipt body without `post` (these routes never post). */
export type SalesReceiptBody = Omit<ReceiptPaymentBody, "post" | "confirmed">;

const SALES_RECEIPTS = "/banking/invoice-receipts";

/** #10 (`sales.create`): the cash and bank ledgers the receipt can go into, and the default. */
export async function getSalesReceiptDefaults(
  signal?: AbortSignal,
): Promise<SalesReceiptDefaultsView> {
  const raw = await apiFetch<unknown>(`${SALES_RECEIPTS}/defaults`, { signal });
  return checked(
    salesReceiptDefaultsView,
    raw,
    `GET ${SALES_RECEIPTS}/defaults`,
  );
}

/** #11 (`sales.create`): the customer's invoices with a balance above zero, oldest first. */
export async function getSalesOpenInvoices(
  partyId: string,
  signal?: AbortSignal,
): Promise<SalesOpenInvoicesResponse> {
  const url = `${SALES_RECEIPTS}/open-invoices?partyId=${encodeURIComponent(partyId)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(salesOpenInvoicesResponse, raw, `GET ${url}`);
}

/** #12 (`sales.view`): the caller's own receipts against invoices. */
export async function listSalesReceipts(
  params: { status?: "draft" | "posted" | undefined; pageSize?: number | undefined },
  signal?: AbortSignal,
): Promise<Paginated<BankingDocumentSummary>> {
  const url = `${SALES_RECEIPTS}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(
    bankingListResponse,
    raw,
    `GET ${url}`,
  ) as Paginated<BankingDocumentSummary>;
}

/** #12 (`sales.view`): one of the caller's own receipts, with its allocations. */
export async function getSalesReceipt(
  id: string,
  signal?: AbortSignal,
): Promise<BankingDocumentDetail> {
  const url = `${SALES_RECEIPTS}/${encodeURIComponent(id)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(bankingDocumentDetail, raw, `GET ${url}`);
}

/** #13 (`sales.create`): a draft receipt with origin `sales`. It is submitted separately; this route never posts. */
export async function createSalesReceipt(
  body: SalesReceiptBody,
  idempotencyKey?: string,
): Promise<BankingWrite> {
  const raw = await apiFetch<unknown>(SALES_RECEIPTS, {
    method: "POST",
    body,
    ...(idempotencyKey
      ? { headers: { "Idempotency-Key": idempotencyKey } }
      : {}),
  });
  return checked(
    bankingWriteResponse,
    raw,
    `POST ${SALES_RECEIPTS}`,
  ) as BankingWrite;
}

/** #14 (`sales.edit`): replaces the caller's own draft at the version they saw. */
export async function updateSalesReceipt(
  id: string,
  body: SalesReceiptBody,
  expectedVersion: number,
): Promise<BankingWrite> {
  const url = `${SALES_RECEIPTS}/${encodeURIComponent(id)}`;
  const raw = await apiFetch<unknown>(url, {
    method: "PUT",
    body: { ...body, expectedVersion },
  });
  return checked(bankingWriteResponse, raw, `PUT ${url}`) as BankingWrite;
}

/** #14 (`sales.edit`): discards the caller's own draft. */
export async function discardSalesReceipt(
  id: string,
  expectedVersion: number,
): Promise<BankingDocumentDetail> {
  const raw = await apiFetch<{ document: BankingDocumentDetail }>(
    `${SALES_RECEIPTS}/${encodeURIComponent(id)}/discard`,
    { method: "POST", body: { expectedVersion } },
  );
  return raw.document;
}

// ------------------------------------------------------------------ Reconciliation and the BRS (T-1607 #1 to #8, T-1614)

const RECON = "/banking/reconciliation";
const reconPath = (bankAccountId: string, tail = ""): string =>
  `${RECON}/${encodeURIComponent(bankAccountId)}${tail}`;

/** #1 (`banking.view`): the bank accounts with their unreconciled counts and dates. */
export async function listReconAccounts(
  signal?: AbortSignal,
): Promise<ReconAccountRow[]> {
  const raw = await apiFetch<unknown>(`${RECON}/accounts`, { signal });
  return checked(reconAccountsResponse, raw, `GET ${RECON}/accounts`).items;
}

/** #2 (`banking.view`): the workspace of one bank account as of a date: BRS, both unmatched lists, matched and stale matches. */
export async function getReconWorkspace(
  bankAccountId: string,
  asOf: string,
  signal?: AbortSignal,
): Promise<ReconWorkspace> {
  const url = `${reconPath(bankAccountId)}${buildAccountingQuery({ asOf })}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(reconWorkspace, raw, `GET ${url}`);
}

/** #7 (`banking.view`): the BRS alone as of a date. */
export async function getReconBrs(
  bankAccountId: string,
  asOf: string,
  signal?: AbortSignal,
): Promise<BrsStatement> {
  const url = `${reconPath(bankAccountId, "/brs")}${buildAccountingQuery({ asOf })}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(brsStatement, raw, `GET ${url}`);
}

/** #3 (`banking.edit`): the pairs the auto-match would make. Matches nothing; the answer's `token` goes back with #4. */
export async function previewAutoMatch(
  bankAccountId: string,
  asOf: string,
): Promise<ReconProposalResponse> {
  const url = reconPath(bankAccountId, "/auto-match/preview");
  const raw = await apiFetch<unknown>(url, { method: "POST", body: { asOf } });
  return checked(reconProposalResponse, raw, `POST ${url}`);
}

/** #4 (`banking.edit`): confirms exactly what the preview showed (`expected` is its count and token; HANDOFF section 9.4). */
export async function confirmAutoMatch(
  bankAccountId: string,
  body: AutoMatchBody,
): Promise<{ created: number; matches: ReconMatch[] }> {
  const url = reconPath(bankAccountId, "/auto-match");
  const raw = await apiFetch<unknown>(url, { method: "POST", body });
  return checked(autoMatchResponse, raw, `POST ${url}`);
}

/** #5 (`banking.edit`): a manual match (book entries and statement lines with equal sums) or a bank-date match (no lines, `clearedOn`). */
export async function createReconMatch(
  bankAccountId: string,
  body: Pick<ManualMatchBody, "voucherIds" | "txnIds" | "clearedOn">,
): Promise<ReconMatch> {
  const url = reconPath(bankAccountId, "/matches");
  const raw = await apiFetch<{ match: unknown }>(url, {
    method: "POST",
    body,
  });
  return checked(reconMatch, raw.match, `POST ${url}`);
}

/** #6 (`banking.edit`): undoes a match; its entries and lines return to the unmatched lists. */
export async function undoReconMatch(
  bankAccountId: string,
  matchId: string,
  reason?: string,
): Promise<ReconMatch> {
  const url = reconPath(bankAccountId, `/matches/${encodeURIComponent(matchId)}/undo`);
  const raw = await apiFetch<{ match: unknown }>(url, {
    method: "POST",
    body: reason ? { reason } : {},
  });
  return checked(reconMatch, raw.match, `POST ${url}`);
}

/** #8 (`banking.create`): a receipt or payment from an unmatched statement line (date, amount and bank come from the line). Saved as a draft unless `post` and `confirmed`. */
export async function createEntryFromStatementLine(
  bankAccountId: string,
  txnId: string,
  body: StatementLineEntryBody,
  idempotencyKey?: string,
): Promise<BankingWrite> {
  const url = reconPath(
    bankAccountId,
    `/statement-lines/${encodeURIComponent(txnId)}/entry`,
  );
  const raw = await apiFetch<unknown>(url, {
    method: "POST",
    body,
    ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
  });
  return checked(bankingWriteResponse, raw, `POST ${url}`) as BankingWrite;
}

// ------------------------------------------------------------------ settle on account (T-4213; endpoints T-4203)

/** The list's query as the page builds it: `onlyUnsettled` is a boolean here and becomes the API's string. */
export type OnAccountListParams = Partial<
  Omit<OnAccountListQuery, "page" | "pageSize" | "onlyUnsettled">
> & {
  page?: number | undefined;
  pageSize?: number | undefined;
  onlyUnsettled?: boolean | undefined;
};

/** Money on account in party ledgers (statement rows, manual vouchers, journals, Banking documents) with the unmatched totals (`banking.view`). */
export async function listOnAccount(
  params: OnAccountListParams,
  signal?: AbortSignal,
): Promise<OnAccountListResponse> {
  const { onlyUnsettled, ...rest } = params;
  const url = `/banking/on-account${buildAccountingQuery({
    ...rest,
    ...(onlyUnsettled === undefined
      ? {}
      : { onlyUnsettled: onlyUnsettled ? "true" : "false" }),
  })}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(onAccountListResponse, raw, `GET ${url}`);
}

const voucherPath = (voucherId: string): string =>
  `/banking/on-account/vouchers/${encodeURIComponent(voucherId)}`;

/** One voucher's current matches, released history and the concurrency token (`banking.view`). */
export async function getVoucherSettlements(
  voucherId: string,
  signal?: AbortSignal,
): Promise<VoucherSettlementDetail> {
  const raw = await apiFetch<unknown>(voucherPath(voucherId), { signal });
  return checked(voucherSettlementDetail, raw, `GET ${voucherPath(voucherId)}`);
}

/** Replaces the voucher's whole set of matches (`banking.edit`). A stale token answers 409 `BANKING_SETTLEMENT_CHANGED`. */
export async function putVoucherSettlements(
  voucherId: string,
  body: PutVoucherSettlementsBody,
): Promise<VoucherSettlementDetail> {
  const url = `${voucherPath(voucherId)}/settlements`;
  const raw = await apiFetch<unknown>(url, { method: "PUT", body });
  return checked(voucherSettlementDetail, raw, `PUT ${url}`);
}

// Small balances cleared together (T-5503).

export async function getSmallBalances(side: SmallBalanceSide, upTo: string, signal?: AbortSignal): Promise<SmallBalancesResponse> {
  return checked(smallBalancesResponse, await apiFetch<unknown>(`/banking/small-balances${buildAccountingQuery({ side, upTo })}`, { signal }), "GET /banking/small-balances");
}

export async function writeOffSmallBalances(body: WriteOffSmallBalancesBody): Promise<WriteOffSmallBalancesResult> {
  return checked(writeOffSmallBalancesResult, await apiFetch<unknown>("/banking/small-balances", { method: "POST", body }), "POST /banking/small-balances");
}

export async function matchSmallBalance(id: string): Promise<SmallBalanceWriteOff> {
  return checked(smallBalanceResult, await apiFetch<unknown>(`/banking/small-balances/${id}/match`, { method: "POST" }), "POST /banking/small-balances/:id/match").writeOff;
}

export async function cancelSmallBalance(id: string, reason: string): Promise<SmallBalanceWriteOff> {
  return checked(smallBalanceResult, await apiFetch<unknown>(`/banking/small-balances/${id}/cancel`, { method: "POST", body: { reason } }), "POST /banking/small-balances/:id/cancel").writeOff;
}
