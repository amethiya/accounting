import {
  bankAccountResponse,
  costCentreResponse,
  itemGroupResponse,
  expenseCategoryResponse,
  hsnCodeResponse,
  itemResponse,
  ledgerGroupResponse,
  ledgerResponse,
  partyResponse,
  paginated,
  taxRateResponse,
} from '@books/shared';
import type {
  BankAccountResponse,
  CostCentreResponse,
  CreateBankAccountBody,
  CreateCostCentreBody,
  CreateItemGroupBody,
  ItemGroupResponse,
  ListItemGroupsQuery,
  UpdateItemGroupBody,
  CreateExpenseCategoryBody,
  CreateHsnCodeBody,
  CreateItemBody,
  CreateLedgerBody,
  CreateLedgerGroupBody,
  CreatePartyBody,
  CreateTaxRateBody,
  ExpenseCategoryResponse,
  HsnCodeResponse,
  ItemResponse,
  LedgerGroupResponse,
  LedgerResponse,
  ListBankAccountsQuery,
  ListCostCentresQuery,
  ListExpenseCategoriesQuery,
  ListHsnCodesQuery,
  ListItemsQuery,
  ListLedgerGroupsQuery,
  ListLedgersQuery,
  ListPartiesQuery,
  ListTaxRatesQuery,
  Paginated,
  PartyResponse,
  TaxRateResponse,
  UpdateBankAccountBody,
  UpdateCostCentreBody,
  UpdateExpenseCategoryBody,
  UpdateHsnCodeBody,
  UpdateItemBody,
  UpdateLedgerBody,
  UpdateLedgerGroupBody,
  UpdatePartyBody,
  UpdateTaxRateBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * The eight Masters resources (T-0301), keyed exactly as their URL segment
 * under `/api/v1/masters/<r>` (T-0311 WP-E1 §API layer).
 */
export type MasterResource =
  | 'ledger-groups'
  | 'ledgers'
  | 'parties'
  | 'items'
  | 'bank-accounts'
  | 'tax-rates'
  | 'hsn-codes'
  | 'expense-categories'
  | 'cost-centres'
  | 'item-groups';

/**
 * `row`/`create`/`update`/`listQuery` per resource, built from `@books/shared`'s
 * inferred types (D5) — the frontend never redeclares a masters shape of its
 * own. Every function below is generic over `MasterResource` so a new
 * resource (WP-E2) is a type-map entry plus a `RESPONSE_SCHEMA` entry, not a
 * new set of functions.
 */
interface MasterTypeMap {
  'ledger-groups': {
    row: LedgerGroupResponse;
    create: CreateLedgerGroupBody;
    update: UpdateLedgerGroupBody;
    listQuery: ListLedgerGroupsQuery;
  };
  ledgers: {
    row: LedgerResponse;
    create: CreateLedgerBody;
    update: UpdateLedgerBody;
    listQuery: ListLedgersQuery;
  };
  parties: {
    row: PartyResponse;
    create: CreatePartyBody;
    update: UpdatePartyBody;
    listQuery: ListPartiesQuery;
  };
  items: {
    row: ItemResponse;
    create: CreateItemBody;
    update: UpdateItemBody;
    listQuery: ListItemsQuery;
  };
  'bank-accounts': {
    row: BankAccountResponse;
    create: CreateBankAccountBody;
    update: UpdateBankAccountBody;
    listQuery: ListBankAccountsQuery;
  };
  'tax-rates': {
    row: TaxRateResponse;
    create: CreateTaxRateBody;
    update: UpdateTaxRateBody;
    listQuery: ListTaxRatesQuery;
  };
  'hsn-codes': {
    row: HsnCodeResponse;
    create: CreateHsnCodeBody;
    update: UpdateHsnCodeBody;
    listQuery: ListHsnCodesQuery;
  };
  'expense-categories': {
    row: ExpenseCategoryResponse;
    create: CreateExpenseCategoryBody;
    update: UpdateExpenseCategoryBody;
    listQuery: ListExpenseCategoriesQuery;
  };
  'cost-centres': {
    row: CostCentreResponse;
    create: CreateCostCentreBody;
    update: UpdateCostCentreBody;
    listQuery: ListCostCentresQuery;
  };
  'item-groups': {
    row: ItemGroupResponse;
    create: CreateItemGroupBody;
    update: UpdateItemGroupBody;
    listQuery: ListItemGroupsQuery;
  };
}

export type MasterRow<R extends MasterResource> = MasterTypeMap[R]['row'];
export type MasterCreateBody<R extends MasterResource> = MasterTypeMap[R]['create'];
export type MasterUpdateBody<R extends MasterResource> = MasterTypeMap[R]['update'];
export type MasterListQueryFor<R extends MasterResource> = Partial<MasterTypeMap[R]['listQuery']>;

/** Per-resource response schema, used only to contract-check dev/test responses (never in production — see `assertShape` below). */
const RESPONSE_SCHEMA: { [R in MasterResource]: z.ZodTypeAny } = {
  'ledger-groups': ledgerGroupResponse,
  ledgers: ledgerResponse,
  parties: partyResponse,
  items: itemResponse,
  'bank-accounts': bankAccountResponse,
  'tax-rates': taxRateResponse,
  'hsn-codes': hsnCodeResponse,
  'expense-categories': expenseCategoryResponse,
  'cost-centres': costCentreResponse,
  'item-groups': itemGroupResponse,
};

/**
 * Vite sets `import.meta.env.DEV` for both `vite dev` and `vitest` (anything
 * that isn't a production build), matching the ticket's "parsed... in dev and
 * test builds, skipped in the production build."
 */
const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function assertShape<R extends MasterResource>(resource: R, path: string, schema: z.ZodTypeAny, data: unknown): void {
  if (!CONTRACT_CHECK_ENABLED) {
    return;
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(
      `shared/api/masters.ts: response for ${path} did not match the shared "${resource}" schema — ${result.error.message}`,
    );
  }
}

function buildQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function listMasters<R extends MasterResource>(
  resource: R,
  query: MasterListQueryFor<R> = {},
  /** Per-request company for the practice review screen (T-1102 D2); omitted, the session's acting company applies. */
  companyId?: string,
): Promise<Paginated<MasterRow<R>>> {
  const path = `/masters/${resource}${buildQueryString(query as Record<string, unknown>)}`;
  const data = await apiFetch<Paginated<MasterRow<R>>>(path, companyId ? { companyId } : {});
  assertShape(resource, `GET ${path}`, paginated(RESPONSE_SCHEMA[resource]), data);
  return data;
}

export async function getMaster<R extends MasterResource>(resource: R, id: string): Promise<MasterRow<R>> {
  const path = `/masters/${resource}/${id}`;
  const data = await apiFetch<MasterRow<R>>(path);
  assertShape(resource, `GET ${path}`, RESPONSE_SCHEMA[resource], data);
  return data;
}

export async function createMaster<R extends MasterResource>(
  resource: R,
  body: MasterCreateBody<R>,
): Promise<MasterRow<R>> {
  const path = `/masters/${resource}`;
  const data = await apiFetch<MasterRow<R>>(path, { method: 'POST', body });
  assertShape(resource, `POST ${path}`, RESPONSE_SCHEMA[resource], data);
  return data;
}

/** Sends exactly the dirty-field subset the caller passes — never the full form value (each `upsert-*` feature builds `patch` with `shared/lib/dirty-fields.ts`'s `pickDirtyFields`). */
export async function updateMaster<R extends MasterResource>(
  resource: R,
  id: string,
  patch: Partial<MasterUpdateBody<R>>,
): Promise<MasterRow<R>> {
  const path = `/masters/${resource}/${id}`;
  const data = await apiFetch<MasterRow<R>>(path, { method: 'PATCH', body: patch });
  assertShape(resource, `PATCH ${path}`, RESPONSE_SCHEMA[resource], data);
  return data;
}

export async function setMasterStatus<R extends MasterResource>(
  resource: R,
  id: string,
  status: 'active' | 'inactive',
): Promise<MasterRow<R>> {
  const path = `/masters/${resource}/${id}/status`;
  const data = await apiFetch<MasterRow<R>>(path, { method: 'PATCH', body: { status } });
  assertShape(resource, `PATCH ${path}`, RESPONSE_SCHEMA[resource], data);
  return data;
}

export interface FetchAllMasterPagesResult<R extends MasterResource> {
  data: Array<MasterRow<R>>;
  /** True when `maxPages` was hit before `totalPages` — callers should warn and show a subtle info banner (see `entities/ledger-group/useAllLedgerGroups.ts`). */
  truncated: boolean;
}

/**
 * Pages through every row of a resource (used by the client-side name
 * resolvers — `useAllLedgerGroups`/`useAllTaxRates`), stopping at the
 * server's own `totalPages` or at `maxPages`, whichever comes first.
 */
export async function fetchAllMasterPages<R extends MasterResource>(
  resource: R,
  query: MasterListQueryFor<R> = {},
  maxPages = 10,
  companyId?: string,
): Promise<FetchAllMasterPagesResult<R>> {
  const pageSize = (query as { pageSize?: number }).pageSize ?? 200;
  let page = 1;
  let totalPages = 1;
  const rows: Array<MasterRow<R>> = [];
  let truncated = false;

   
  while (true) {
    const result = await listMasters(resource, { ...query, page, pageSize } as MasterListQueryFor<R>, companyId);
    rows.push(...result.data);
    totalPages = result.totalPages;
    if (page >= totalPages) {
      break;
    }
    if (page >= maxPages) {
      truncated = true;
      break;
    }
    page += 1;
  }

  return { data: rows, truncated };
}

/** `activeCompanyId ?? 'implicit'` — the company segment every masters query key carries (WP-D's `QueryProvider` clears `['masters', ...]` wholesale on a company change; this segment is defense in depth so a stale entry can never be served under another company). */
export function companyKeyFor(activeCompanyId: string | null | undefined): string {
  return activeCompanyId ?? 'implicit';
}

/**
 * Query keys for every masters resource. `mastersKeys.all` is the root
 * `QueryProvider` clears on a company change; every mutation invalidates it
 * wholesale (see this file's module doc and the ticket's "Invalidation rule")
 * rather than targeting individual lists, because one masters write can
 * affect more than its own resource (creating a party creates a ledger, and
 * so on).
 */
export const mastersKeys = {
  all: (companyKey: string) => ['masters', companyKey] as const,
  list: <R extends MasterResource>(companyKey: string, resource: R, query: MasterListQueryFor<R>) =>
    ['masters', companyKey, resource, 'list', query] as const,
  detail: (companyKey: string, resource: MasterResource, id: string) =>
    ['masters', companyKey, resource, 'detail', id] as const,
  allOf: (companyKey: string, resource: MasterResource) => ['masters', companyKey, resource, 'all'] as const,
};
