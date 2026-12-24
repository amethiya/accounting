import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { getCompanyProfile, companyKeys } from '../../../shared/api/companyProfile.js';
import {
  getInventorySummary,
  getItemLedger,
  getLowStock,
  getStockByGodown,
  getStockSummary,
  getStockValuation,
  getValuationMethods,
  inventoryKeys,
} from '../../../shared/api/inventory.js';
import type { ItemLedgerParams, LowStockParams, StockByGodownParams, StockSummaryParams, StockValuationParams } from '../../../shared/api/inventory.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/** Company-wide counters and flags (`inventory.view`): the nav badge, the sub-nav and the empty states read this. */
export function useInventorySummary(enabled = true, companyId?: string) {
  const sessionKey = useCompanyKey();
  // The review screen's reviewer editors read the client's flags, never the firm's (T-1102 D2).
  const companyKey = companyId ?? sessionKey;
  const allowed = usePermission('inventory.view');
  return useQuery({
    queryKey: inventoryKeys.summary(companyKey),
    queryFn: ({ signal }) => getInventorySummary(signal, companyId),
    enabled: enabled && (allowed || companyId !== undefined) && companyKey !== '',
    staleTime: 20_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useStockSummary(params: StockSummaryParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryKeys.stock(companyKey, params),
    queryFn: ({ signal }) => getStockSummary(params, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useStockByGodown(params: StockByGodownParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryKeys.byGodown(companyKey, params),
    queryFn: ({ signal }) => getStockByGodown(params, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Stock valuation as on a date. Values need `accounting.view`, so a caller without it never enables this (the page checks first). */
export function useStockValuation(params: StockValuationParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryKeys.valuation(companyKey, params),
    queryFn: ({ signal }) => getStockValuation(params, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useLowStock(params: LowStockParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryKeys.lowStock(companyKey, params),
    queryFn: ({ signal }) => getLowStock(params, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useItemLedger(itemId: string, params: ItemLedgerParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: inventoryKeys.ledger(companyKey, itemId, params),
    queryFn: ({ signal }) => getItemLedger(itemId, params, signal),
    enabled: enabled && itemId !== '',
    placeholderData: keepPreviousData,
  });
}

/** Valuation method per financial year (`inventory.view`). Re-read on mount: a movement can lock a year at any time. */
export function useValuationMethods() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('inventory.view');
  return useQuery({
    queryKey: inventoryKeys.methods(companyKey),
    queryFn: ({ signal }) => getValuationMethods(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

/**
 * The active company's financial-year start month (1-12), for clamping a ledger range to one
 * year. Read from the company profile (`company.view`, which every company role holds), not from
 * the accounting settings (`accounting.view`, which a store user does not). `null` until known.
 */
export function useFinancialYearStartMonth(): number | null {
  // The explicit acting company, else the one the server resolved for a single-assignment user (never typed in).
  const companyId = useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'company' ? context.companyId : null;
  });
  const query = useQuery({
    queryKey: companyKeys.profile(companyId ?? ''),
    queryFn: ({ signal }) => getCompanyProfile(companyId as string, signal),
    enabled: companyId !== null,
  });
  return query.data?.financialYearStartMonth ?? null;
}
