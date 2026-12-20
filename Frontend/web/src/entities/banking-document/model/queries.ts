import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import {
  bankingKeys,
  getBankingDefaults,
  getBankingDocument,
  getOpenItems,
  getSalesOpenInvoices,
  getSalesReceipt,
  getSalesReceiptDefaults,
  getSettlements,
  listBankingDocuments,
  listSalesReceipts,
} from "../../../shared/api/banking.js";
import type {
  BankingKind,
  BankingListParams,
  SettlementTargetType,
} from "../../../shared/api/banking.js";
import { useCompanyKey } from "../../../shared/hooks/useCompanyKey.js";

/** `GET /banking/defaults`: the company's cash and bank ledgers, the default per direction and the counterparty ledgers. Cheap, cached a minute. */
export function useBankingDefaults(companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: bankingKeys.defaults(companyKey),
    queryFn: ({ signal }) => getBankingDefaults(signal, companyId),
    enabled: companyKey !== "",
    staleTime: 60_000,
  });
}

/** A page of receipts or payments (`banking.view`). Keeps the previous page on screen while the next loads. */
export function useBankingList(kind: BankingKind, params: BankingListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.list(companyKey, kind, params),
    queryFn: ({ signal }) => listBankingDocuments(kind, params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== "",
  });
}

/** One banking document with its allocations. `companyId` is the review screen's client; a `null` id disables the query. */
export function useBankingDocument(
  kind: BankingKind,
  id: string | null,
  companyId?: string,
) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: bankingKeys.detail(companyKey, kind, id ?? ""),
    queryFn: ({ signal }) =>
      getBankingDocument(kind, id as string, signal, companyId),
    enabled: id !== null && companyKey !== "",
    staleTime: 0,
  });
}

/** The party's open items for allocation (T-1602 #1). A `null` party disables the query. */
export function useOpenItems(
  partyId: string | null,
  direction: "receipt" | "payment",
  excludeDocumentId?: string,
  companyId?: string,
) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const params = {
    partyId: partyId ?? "",
    direction,
    ...(excludeDocumentId ? { excludeDocumentId } : {}),
  };
  return useQuery({
    queryKey: bankingKeys.openItems(companyKey, params),
    queryFn: ({ signal }) =>
      getOpenItems(
        { partyId: partyId as string, direction, excludeDocumentId },
        signal,
        companyId,
      ),
    enabled: partyId !== null && companyKey !== "",
    staleTime: 0,
  });
}

/**
 * What was settled against the given invoices, bills or expenses. `enabled` carries the caller's view permission (fail-closed);
 * an empty id list never calls. The answer is keyed by target id.
 */
export function useSettlements(
  targetType: SettlementTargetType,
  ids: readonly string[],
  enabled: boolean,
) {
  const companyKey = useCompanyKey();
  const sorted = useMemo(() => [...ids].sort(), [ids]);
  return useQuery({
    queryKey: bankingKeys.settlements(companyKey, targetType, sorted),
    queryFn: async ({ signal }) =>
      new Map(
        (await getSettlements(targetType, sorted, signal)).map((v) => [
          v.targetId,
          v,
        ]),
      ),
    enabled: enabled && companyKey !== "" && sorted.length > 0,
    staleTime: 0,
  });
}

/**
 * Every banking write drops the whole `['banking', company]` family (lists, details, open items) plus the sales, purchase and
 * expense documents and accounting reads a settlement or a post moves (T-1611 D9).
 */
export function useInvalidateBanking(companyId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: bankingKeys.company(companyKey),
      }),
      queryClient.invalidateQueries({ queryKey: ["accounting", companyKey] }),
      queryClient.invalidateQueries({ queryKey: ["sales", companyKey] }),
      queryClient.invalidateQueries({ queryKey: ["purchase", companyKey] }),
      queryClient.invalidateQueries({ queryKey: ["expenses", companyKey] }),
    ]);
  }, [queryClient, companyKey]);
}

/** The cash and bank ledgers of the Sales User's receipt dialog (T-1603 #10, `sales.create`). */
export function useSalesReceiptDefaults(enabled: boolean) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.salesReceiptDefaults(companyKey),
    queryFn: ({ signal }) => getSalesReceiptDefaults(signal),
    enabled: enabled && companyKey !== "",
    staleTime: 60_000,
  });
}

/** A customer's invoices that still owe money (T-1603 #11, `sales.create`). A `null` party disables the query. */
export function useSalesOpenInvoices(partyId: string | null, enabled: boolean) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: bankingKeys.salesOpenInvoices(companyKey, partyId ?? ""),
    queryFn: ({ signal }) => getSalesOpenInvoices(partyId as string, signal),
    enabled: enabled && partyId !== null && companyKey !== "",
    staleTime: 0,
  });
}

/** The caller's own draft receipts against invoices (T-1603 #12, `sales.view`): drafts, submitted and returned ones. */
export function useOwnDraftInvoiceReceipts(enabled: boolean) {
  const companyKey = useCompanyKey();
  const params = { status: "draft" as const, pageSize: 100 };
  return useQuery({
    queryKey: bankingKeys.salesReceipts(companyKey, params),
    queryFn: ({ signal }) => listSalesReceipts(params, signal),
    enabled: enabled && companyKey !== "",
    staleTime: 0,
  });
}

/** One of the caller's own receipts, for Edit (T-1603 #12). A `null` id disables the query. */
export function useOwnInvoiceReceipt(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: [...bankingKeys.salesReceipts(companyKey, { id })],
    queryFn: ({ signal }) => getSalesReceipt(id as string, signal),
    enabled: id !== null && companyKey !== "",
    staleTime: 0,
  });
}
