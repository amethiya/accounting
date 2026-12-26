import {
  adjustmentDetail,
  adjustmentResult,
  godownDetail,
  godownView,
  inventoryDocPage,
  inventorySummaryResponse,
  itemLedgerResponse,
  itemResponse,
  itemValuationMethods,
  lowStockResponse,
  paginated,
  stockByGodownResponse,
  stockSummaryResponse,
  stockValuationResponse,
  transferDetail,
  transferResult,
  valuationMethodsResponse,
} from '@books/shared';
import type {
  AdjustmentBody,
  AdjustmentDetail,
  CreateGodownBody,
  CreateItemBody,
  GodownDetail,
  GodownView,
  InventoryDocSummary,
  InventorySummaryResponse,
  ItemLedgerResponse,
  ItemResponse,
  ItemValuationMethods,
  LowStockResponse,
  Paginated,
  StockByGodownResponse,
  StockSummaryResponse,
  StockValuationResponse,
  StockWarning,
  TransferBody,
  TransferDetail,
  UpdateGodownBody,
  UpdateItemBody,
  ValuationMethod,
  ValuationMethodsResponse,
} from '@books/shared';
import type { z } from 'zod';

import { buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed calls for inventory (T-1203 #1-#12, T-1209 #1-#2). Shapes are the shared Zod schemas'
 * inferred types, checked against them in dev builds only (the `settings.ts` convention).
 * Quantities and money are decimal STRINGS and stay strings. The company is the session's
 * active company (the `X-Company-Id` header), never a parameter here (HANDOFF section 9.8).
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/inventory.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

export interface StockSummaryParams {
  asOf?: string | undefined;
  godownId?: string | undefined;
  /** Comma-separated item ids (at most 100): the entry forms' batched "Available" lookup (T-1208 D3). */
  itemIds?: string | undefined;
  search?: string | undefined;
  lowOnly?: boolean | undefined;
  overOnly?: boolean | undefined;
  groupId?: string | undefined;
  categoryId?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
  sort?: 'name' | 'code' | 'quantity' | 'value' | undefined;
  order?: 'asc' | 'desc' | undefined;
}

export interface StockByGodownParams {
  asOf?: string | undefined;
  godownId?: string | undefined;
  itemId?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface ItemLedgerParams {
  from?: string | undefined;
  to?: string | undefined;
  godownId?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface StockValuationParams {
  asOf?: string | undefined;
  godownId?: string | undefined;
  search?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface LowStockParams {
  godownId?: string | undefined;
}

export interface GodownListParams {
  search?: string | undefined;
  status?: 'active' | 'inactive' | 'all' | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
  sort?: string | undefined;
}

export async function getInventorySummary(signal?: AbortSignal, companyId?: string): Promise<InventorySummaryResponse> {
  const raw = await apiFetch<unknown>('/inventory/summary', { signal, ...(companyId ? { companyId } : {}) });
  return checked(inventorySummaryResponse, raw, 'GET /inventory/summary');
}

export async function getStockSummary(params: StockSummaryParams, signal?: AbortSignal, companyId?: string): Promise<StockSummaryResponse> {
  const path = `/inventory/stock${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal, ...(companyId ? { companyId } : {}) });
  return checked(stockSummaryResponse, raw, `GET ${path}`);
}

export async function getStockByGodown(params: StockByGodownParams, signal?: AbortSignal): Promise<StockByGodownResponse> {
  const path = `/inventory/stock/by-godown${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal });
  return checked(stockByGodownResponse, raw, `GET ${path}`);
}

export async function getItemLedger(itemId: string, params: ItemLedgerParams, signal?: AbortSignal): Promise<ItemLedgerResponse> {
  const path = `/inventory/items/${encodeURIComponent(itemId)}/ledger${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal });
  return checked(itemLedgerResponse, raw, `GET ${path}`);
}

/** T-1708 #1: stock valuation as on a date (`inventory.view` and `accounting.view`). */
export async function getStockValuation(params: StockValuationParams, signal?: AbortSignal): Promise<StockValuationResponse> {
  const path = `/inventory/reports/valuation${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal });
  return checked(stockValuationResponse, raw, `GET ${path}`);
}

/** T-1708 #2: items at or below their reorder level; quantities only. */
export async function getLowStock(params: LowStockParams, signal?: AbortSignal): Promise<LowStockResponse> {
  const path = `/inventory/reports/low-stock${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal });
  return checked(lowStockResponse, raw, `GET ${path}`);
}

export async function listGodowns(params: GodownListParams, signal?: AbortSignal, companyId?: string): Promise<Paginated<GodownView>> {
  const path = `/inventory/godowns${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal, ...(companyId ? { companyId } : {}) });
  return checked(paginated(godownView), raw, `GET ${path}`) as Paginated<GodownView>;
}

export async function getGodown(id: string, signal?: AbortSignal): Promise<GodownDetail> {
  const path = `/inventory/godowns/${encodeURIComponent(id)}`;
  const raw = await apiFetch<unknown>(path, { signal });
  return checked(godownDetail, raw, `GET ${path}`);
}

export async function createGodown(body: CreateGodownBody): Promise<GodownView> {
  const raw = await apiFetch<unknown>('/inventory/godowns', { method: 'POST', body });
  return checked(godownView, raw, 'POST /inventory/godowns');
}

/** Sends exactly the dirty-field subset the caller passes. */
export async function updateGodown(id: string, patch: UpdateGodownBody): Promise<GodownView> {
  const path = `/inventory/godowns/${encodeURIComponent(id)}`;
  const raw = await apiFetch<unknown>(path, { method: 'PATCH', body: patch });
  return checked(godownView, raw, `PATCH ${path}`);
}

export async function setGodownStatus(id: string, status: 'active' | 'inactive'): Promise<GodownView> {
  const path = `/inventory/godowns/${encodeURIComponent(id)}/status`;
  const raw = await apiFetch<unknown>(path, { method: 'PATCH', body: { status } });
  return checked(godownView, raw, `PATCH ${path}`);
}

export async function makeGodownDefault(id: string): Promise<GodownView> {
  const path = `/inventory/godowns/${encodeURIComponent(id)}/make-default`;
  const raw = await apiFetch<unknown>(path, { method: 'POST', body: {} });
  return checked(godownView, raw, `POST ${path}`);
}

export async function getValuationMethods(signal?: AbortSignal): Promise<ValuationMethodsResponse> {
  const raw = await apiFetch<unknown>('/inventory/valuation-methods', { signal });
  return checked(valuationMethodsResponse, raw, 'GET /inventory/valuation-methods');
}

export async function putValuationMethod(financialYearId: string, method: ValuationMethod): Promise<ValuationMethodsResponse> {
  const path = `/inventory/valuation-methods/${encodeURIComponent(financialYearId)}`;
  const raw = await apiFetch<unknown>(path, { method: 'PUT', body: { method } });
  return checked(valuationMethodsResponse, raw, `PUT ${path}`);
}

/** T-6606: one item's own method, or null while it follows the company. */
export async function getItemValuationMethods(itemId: string, signal?: AbortSignal): Promise<ItemValuationMethods> {
  const path = `/inventory/items/${encodeURIComponent(itemId)}/valuation-methods`;
  return checked(itemValuationMethods, await apiFetch<unknown>(path, { signal }), `GET ${path}`);
}

export async function putItemValuationMethod(itemId: string, financialYearId: string, method: ValuationMethod | null): Promise<ItemValuationMethods> {
  const path = `/inventory/items/${encodeURIComponent(itemId)}/valuation-methods/${encodeURIComponent(financialYearId)}`;
  return checked(itemValuationMethods, await apiFetch<unknown>(path, { method: 'PUT', body: { method } }), `PUT ${path}`);
}

/** T-1209: goods items through the stock-keeping door (no item type, rates the caller may not see are refused). */
export async function createStockItem(body: Omit<CreateItemBody, 'itemType'>): Promise<ItemResponse> {
  const raw = await apiFetch<unknown>('/inventory/items', { method: 'POST', body });
  return checked(itemResponse, raw, 'POST /inventory/items');
}

export async function updateStockItem(id: string, patch: Omit<UpdateItemBody, 'itemType'>): Promise<ItemResponse> {
  const path = `/inventory/items/${encodeURIComponent(id)}`;
  const raw = await apiFetch<unknown>(path, { method: 'PATCH', body: patch });
  return checked(itemResponse, raw, `PATCH ${path}`);
}

/**
 * Every key starts `['inventory', <company key>]`, so the tenant cache drop on a context switch
 * (`QueryProvider`) removes the whole family and two companies never share an entry.
 */
export const inventoryKeys = {
  all: ['inventory'] as const,
  company: (companyKey: string) => ['inventory', companyKey] as const,
  summary: (companyKey: string) => ['inventory', companyKey, 'summary'] as const,
  stock: (companyKey: string, params: StockSummaryParams) => ['inventory', companyKey, 'stock', params] as const,
  byGodown: (companyKey: string, params: StockByGodownParams) => ['inventory', companyKey, 'by-godown', params] as const,
  valuation: (companyKey: string, params: StockValuationParams) => ['inventory', companyKey, 'valuation', params] as const,
  lowStock: (companyKey: string, params: LowStockParams) => ['inventory', companyKey, 'low-stock', params] as const,
  ledger: (companyKey: string, itemId: string, params: ItemLedgerParams) =>
    ['inventory', companyKey, 'ledger', itemId, params] as const,
  godowns: (companyKey: string, params: GodownListParams) => ['inventory', companyKey, 'godowns', params] as const,
  godownOptions: (companyKey: string) => ['inventory', companyKey, 'godown-options'] as const,
  methods: (companyKey: string) => ['inventory', companyKey, 'valuation-methods'] as const,
};

// ------------------------------------------------------------ stock documents (T-1204 #1-#14)

export type InventoryDocKind = 'transfer' | 'adjustment';
type DocBody = { transfer: TransferBody; adjustment: AdjustmentBody };
type DocDetail = { transfer: TransferDetail; adjustment: AdjustmentDetail };

export interface InventoryDocListParams {
  status?: 'draft' | 'posted' | 'discarded' | 'voided' | undefined;
  from?: string | undefined;
  to?: string | undefined;
  godownId?: string | undefined;
  itemId?: string | undefined;
  search?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
  sort?: 'date' | 'number' | undefined;
  order?: 'asc' | 'desc' | undefined;
}

/** A write's answer: the document plus the warnings the server computed (`STOCK_GOES_NEGATIVE`, `DATE_IN_FUTURE`). */
export interface InventoryDocWrite<K extends InventoryDocKind> {
  doc: DocDetail[K];
  warnings: StockWarning[];
}

const SEGMENT: Record<InventoryDocKind, string> = { transfer: 'transfers', adjustment: 'adjustments' };
const docPath = (kind: InventoryDocKind, id?: string, action?: string): string =>
  `/inventory/${SEGMENT[kind]}${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;
const detailSchema = { transfer: transferDetail, adjustment: adjustmentDetail } as const;
const resultSchema = { transfer: transferResult, adjustment: adjustmentResult } as const;

function unwrap<K extends InventoryDocKind>(kind: K, raw: unknown, what: string): InventoryDocWrite<K> {
  const result = checked(resultSchema[kind], raw, what) as { transfer?: DocDetail['transfer']; adjustment?: DocDetail['adjustment']; warnings: StockWarning[] };
  return { doc: (kind === 'transfer' ? result.transfer : result.adjustment) as DocDetail[K], warnings: result.warnings };
}

export async function listInventoryDocs(kind: InventoryDocKind, params: InventoryDocListParams, signal?: AbortSignal): Promise<Paginated<InventoryDocSummary>> {
  const path = `${docPath(kind)}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(path, { signal });
  return checked(inventoryDocPage, raw, `GET ${path}`) as Paginated<InventoryDocSummary>;
}

/** `companyId` is the review screen's per-request client (T-1102 D2); omitted, the session's company applies. */
export async function getInventoryDoc<K extends InventoryDocKind>(kind: K, id: string, signal?: AbortSignal, companyId?: string): Promise<DocDetail[K]> {
  const path = docPath(kind, id);
  const raw = await apiFetch<unknown>(path, { signal, ...(companyId ? { companyId } : {}) });
  return checked(detailSchema[kind], raw, `GET ${path}`) as DocDetail[K];
}

export async function createInventoryDoc<K extends InventoryDocKind>(kind: K, body: DocBody[K], post: boolean, idempotencyKey?: string): Promise<InventoryDocWrite<K>> {
  const path = docPath(kind);
  const raw = await apiFetch<unknown>(path, { method: 'POST', body: { ...body, post }, ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}) });
  return unwrap(kind, raw, `POST ${path}`);
}

export async function updateInventoryDoc<K extends InventoryDocKind>(
  kind: K,
  id: string,
  body: DocBody[K],
  expectedVersion: number,
  companyId?: string,
): Promise<InventoryDocWrite<K>> {
  const path = docPath(kind, id);
  const raw = await apiFetch<unknown>(path, { method: 'PUT', body: { ...body, expectedVersion }, ...(companyId ? { companyId } : {}) });
  return unwrap(kind, raw, `PUT ${path}`);
}

export async function postInventoryDoc<K extends InventoryDocKind>(kind: K, id: string, expectedVersion: number): Promise<InventoryDocWrite<K>> {
  const path = docPath(kind, id, 'post');
  const raw = await apiFetch<unknown>(path, { method: 'POST', body: { expectedVersion } });
  return unwrap(kind, raw, `POST ${path}`);
}

export async function discardInventoryDoc(kind: InventoryDocKind, id: string, expectedVersion: number): Promise<void> {
  await apiFetch<unknown>(docPath(kind, id, 'discard'), { method: 'POST', body: { expectedVersion } });
}

export async function voidInventoryDoc<K extends InventoryDocKind>(kind: K, id: string, expectedVersion: number, reason: string): Promise<InventoryDocWrite<K>> {
  const path = docPath(kind, id, 'void');
  const raw = await apiFetch<unknown>(path, { method: 'POST', body: { expectedVersion, reason } });
  return unwrap(kind, raw, `POST ${path}`);
}

/** Keys of the stock-document reads; they sit under `['inventory', company]`, so one invalidation refreshes lists, stock and counters. */
export const inventoryDocKeys = {
  list: (companyKey: string, kind: InventoryDocKind, params: InventoryDocListParams) => ['inventory', companyKey, 'docs', kind, params] as const,
  detail: (companyKey: string, kind: InventoryDocKind, id: string) => ['inventory', companyKey, 'doc', kind, id] as const,
  available: (companyKey: string, asOf: string, godownId: string, itemIds: string) =>
    ['inventory', companyKey, 'available', asOf, godownId, itemIds] as const,
};
