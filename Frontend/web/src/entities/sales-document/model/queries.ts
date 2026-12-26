import type { ConversionTargetType, SalesInvoiceTemplate } from '@books/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fetchAllMasterPages, getMaster, mastersKeys } from '../../../shared/api/masters.js';
import {
  getConversionCandidates,
  getCreditNote,
  getInvoice,
  getRecurringProfile,
  getSalesDefaults,
  getSalesDocument,
  getSalesTcsOptions,
  listCreditNotes,
  listInvoices,
  listRecurringProfiles,
  listSalesDocuments,
  salesKeys,
} from '../../../shared/api/sales.js';
import type { CreditNoteListParams, RecurringListParams, SalesDocumentListParams, SalesInvoiceListParams, SalesSegmentType } from '../../../shared/api/sales.js';
import { listSalesAgents } from '../../../shared/api/salesAgents.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** `GET /sales/defaults`: the supplier state, round-off, terms and the features that decide the tabs. Cheap and stable, so cached a minute. */
export function useSalesDefaults(companyId?: string, enabled = true) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: salesKeys.defaults(companyKey),
    queryFn: ({ signal }) => getSalesDefaults(signal, companyId),
    enabled: enabled && companyKey !== '',
    staleTime: 60_000,
  });
}

/** T-6707: the kinds of sale that carry TCS for this customer. Empty for a customer or date where none applies. */
export function useSalesTcsOptions(customerId: string | undefined, date: string, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: salesKeys.list(companyKey, 'tcs-options', { customerId, date }),
    queryFn: ({ signal }) => getSalesTcsOptions(customerId as string, date, signal, companyId),
    enabled: customerId !== undefined && date !== '' && companyKey !== '',
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** A page of invoices (`sales.view`). Keeps the previous page on screen while the next loads. */
export function useInvoiceList(params: SalesInvoiceListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: salesKeys.list(companyKey, 'invoices', params),
    queryFn: ({ signal }) => listInvoices(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One invoice with its lines. `companyId` is the review screen's client; a `null` id disables the query. */
export function useInvoice(id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: salesKeys.detail(companyKey, 'invoices', id ?? ''),
    queryFn: ({ signal }) => getInvoice(id as string, signal, companyId),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** A page of quotations, orders or challans (`sales.view`), with the `derivedStatus` filter. */
export function useSalesDocumentList(type: SalesSegmentType, params: SalesDocumentListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: salesKeys.list(companyKey, type, params),
    queryFn: ({ signal }) => listSalesDocuments(type, params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One quotation, order or challan with its lines. `companyId` is the review screen's client; a `null` id disables the query. */
export function useSalesDocument(type: SalesSegmentType, id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: salesKeys.detail(companyKey, type, id ?? ''),
    queryFn: ({ signal }) => getSalesDocument(type, id as string, signal, companyId),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** Issued sources of one customer that can be converted to `targetType`, with per-line remaining (T-1304 #11). */
export function useConversionCandidates(targetType: ConversionTargetType, customerId: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: [...salesKeys.company(companyKey), 'candidates', targetType, customerId ?? ''] as const,
    queryFn: ({ signal }) => getConversionCandidates(targetType, customerId as string, signal),
    enabled: customerId !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** Every agent of the company, active and not: a saved document may name one who has left. */
export function useSalesAgents(enabled = true, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: [...salesKeys.company(companyKey), 'agents'] as const,
    queryFn: ({ signal }) => listSalesAgents(signal, companyId),
    enabled: enabled && companyKey !== '',
    staleTime: 60_000,
  });
}

/** The company's active GST rates (rate and cess), for the line grid's GST select and the live totals. One page of 200 is the whole list. */
export function useSalesTaxRates(companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: [...mastersKeys.allOf(companyKey, 'tax-rates'), 'active'] as const,
    queryFn: async () => (await fetchAllMasterPages('tax-rates', { status: 'all', pageSize: 200 }, 10, companyId)).data,
    enabled: companyKey !== '',
    staleTime: 60_000,
  });
}

/**
 * Every sales write drops the whole `['sales', company]` family and the stock reads (a post or a cancel moves stock),
 * the way inventory writes do (T-1311 D9).
 */
export function useInvalidateSales(companyId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: salesKeys.company(companyKey) }),
      queryClient.invalidateQueries({ queryKey: ['inventory', companyKey] }),
    ]);
  }, [queryClient, companyKey]);
}

/** A page of credit notes (`sales.view`). */
export function useCreditNoteList(params: CreditNoteListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: salesKeys.list(companyKey, 'credit-notes', params),
    queryFn: ({ signal }) => listCreditNotes(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One credit note with its lines. `companyId` is the review screen's client; a `null` id disables the query. */
export function useCreditNote(id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: salesKeys.detail(companyKey, 'credit-notes', id ?? ''),
    queryFn: ({ signal }) => getCreditNote(id as string, signal, companyId),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/** A page of recurring profiles (`sales.view`). */
export function useRecurringList(params: RecurringListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: salesKeys.list(companyKey, 'recurring', params),
    queryFn: ({ signal }) => listRecurringProfiles(params, signal),
    placeholderData: keepPreviousData,
    enabled: companyKey !== '',
  });
}

/** One recurring profile with its template and recent drafts. A `null` id disables the query. */
export function useRecurringProfile(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: salesKeys.detail(companyKey, 'recurring', id ?? ''),
    queryFn: ({ signal }) => getRecurringProfile(id as string, signal),
    enabled: id !== null && companyKey !== '',
    staleTime: 0,
  });
}

/**
 * The names a saved recurring template needs to fill the entry form: its customer and each distinct item, fetched by id
 * (the template stores ids only). Resolves once every one has answered; a failure of any is the query's error.
 */
export function useRecurringTemplateRefs(template: SalesInvoiceTemplate | null) {
  const companyKey = useCompanyKey();
  const itemIds = template ? [...new Set(template.lines.map((l) => l.itemId))].sort() : [];
  return useQuery({
    queryKey: [...salesKeys.company(companyKey), 'recurring-refs', template?.customerId ?? '', itemIds.join(',')] as const,
    queryFn: async () => {
      const ledgerId = template?.salesLedgerId ?? null;
      // The ledger's name is a nicety: a caller who cannot read ledgers still gets the form, with the ledger shown by its default label.
      const ledger = ledgerId ? await getMaster('ledgers', ledgerId).catch(() => null) : null;
      const [party, ...items] = await Promise.all([getMaster('parties', template?.customerId as string), ...itemIds.map((id) => getMaster('items', id))]);
      return { party, items, ledger };
    },
    enabled: template !== null && companyKey !== '',
    staleTime: 0,
  });
}
