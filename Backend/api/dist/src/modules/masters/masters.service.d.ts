import type { Paginated, PartyType } from '@books/shared';
import type { PoolClient } from 'pg';
import * as bankAccountsRepo from './masters.bank-accounts.repository.js';
import type { CreateBankAccountBody, BankAccountResponse, ListBankAccountsQuery, UpdateBankAccountBody } from './masters.bank-accounts.schema.js';
import * as expenseCategoriesRepo from './masters.expense-categories.repository.js';
import type { CreateExpenseCategoryBody, ExpenseCategoryResponse, ListExpenseCategoriesQuery, UpdateExpenseCategoryBody } from './masters.expense-categories.schema.js';
import type { CreateHsnCodeBody, HsnCodeResponse, ListHsnCodesQuery, UpdateHsnCodeBody } from './masters.hsn-codes.schema.js';
import type { CreateItemBody, ItemRecord, ListItemsQuery, UpdateItemBody } from './masters.items.schema.js';
import * as ledgerGroupsRepo from './masters.ledger-groups.repository.js';
import type { CreateLedgerGroupBody, LedgerGroupResponse, ListLedgerGroupsQuery, UpdateLedgerGroupBody } from './masters.ledger-groups.schema.js';
import * as ledgersRepo from './masters.ledgers.repository.js';
import type { CreateLedgerBody, LedgerResponse, ListLedgersQuery, UpdateLedgerBody } from './masters.ledgers.schema.js';
import * as partiesRepo from './masters.parties.repository.js';
import type { CreatePartyBody, ListPartiesQuery, PartyResponse, UpdatePartyBody } from './masters.parties.schema.js';
import type { MasterStatusValue } from './masters.schema.js';
import type { CreateTaxRateBody, ListTaxRatesQuery, TaxRateResponse, UpdateTaxRateBody } from './masters.tax-rates.schema.js';
/**
 * All business logic for the eight masters resources (T-0301) — one file,
 * per HANDOFF §3.1 ("all business logic lives in services") and matching
 * `tenancy.service.ts`'s precedent of keeping one module's several resources
 * in one file, organised by section. Repositories (`masters.<resource>
 * .repository.ts`) do data access only; `masters.resource.ts`/`masters
 * .controller.ts` do HTTP translation only.
 */
export interface Actor {
    userId?: string;
    ip?: string;
    requestId?: string;
}
export declare function listLedgerGroups(client: PoolClient, companyId: string, query: ListLedgerGroupsQuery): Promise<Paginated<LedgerGroupResponse>>;
export declare function getLedgerGroup(client: PoolClient, companyId: string, id: string): Promise<LedgerGroupResponse>;
export declare function createLedgerGroup(client: PoolClient, companyId: string, body: CreateLedgerGroupBody, actor: Actor): Promise<LedgerGroupResponse>;
export declare function updateLedgerGroup(client: PoolClient, companyId: string, id: string, body: UpdateLedgerGroupBody, actor: Actor): Promise<LedgerGroupResponse>;
export declare function setLedgerGroupStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<LedgerGroupResponse>;
export declare function listLedgers(client: PoolClient, companyId: string, query: ListLedgersQuery): Promise<Paginated<LedgerResponse>>;
/** T-1301: a ledger by exact (case-insensitive) name, or null. Read-only; for modules that adopt a ledger they rely on. */
export declare function findLedgerByName(client: PoolClient, companyId: string, name: string): Promise<LedgerResponse | null>;
export declare function getLedger(client: PoolClient, companyId: string, id: string): Promise<LedgerResponse>;
/**
 * `opts.isSystem` is for a module that provisions a ledger it relies on
 * (accounting's ledger defaults, T-1301 D7); the HTTP path never sets it.
 */
export declare function createLedger(client: PoolClient, companyId: string, body: CreateLedgerBody, actor: Actor, opts?: {
    isSystem?: boolean;
}): Promise<LedgerResponse>;
export declare function updateLedger(client: PoolClient, companyId: string, id: string, body: UpdateLedgerBody, actor: Actor): Promise<LedgerResponse>;
export declare function setLedgerStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<LedgerResponse>;
/**
 * T-1301 D11: a module that holds documents about a party (sales) registers a
 * guard that may refuse a change to it, following the item-guard pattern below.
 * Guards run before the write, inside the caller's transaction, and throw an
 * `AppError` to refuse. Today the only guarded change is `partyType` becoming
 * `supplier`.
 */
export interface PartyChangeContext {
    client: PoolClient;
    companyId: string;
    actor: Actor;
}
export interface PartyChange {
    existing: PartyResponse;
    /** Only set when this change sets a `partyType` that differs from `existing`. */
    partyType?: PartyType;
}
export type PartyChangeGuard = (ctx: PartyChangeContext, change: PartyChange) => Promise<void>;
export declare function registerPartyChangeGuard(guard: PartyChangeGuard): void;
export declare function listParties(client: PoolClient, companyId: string, query: ListPartiesQuery): Promise<Paginated<PartyResponse>>;
export declare function getParty(client: PoolClient, companyId: string, id: string): Promise<PartyResponse>;
export declare function createParty(client: PoolClient, companyId: string, body: CreatePartyBody, actor: Actor): Promise<PartyResponse>;
export declare function updateParty(client: PoolClient, companyId: string, id: string, body: UpdatePartyBody, actor: Actor): Promise<PartyResponse>;
export declare function setPartyStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<PartyResponse>;
export declare function listItems(client: PoolClient, companyId: string, query: ListItemsQuery): Promise<Paginated<ItemRecord>>;
export declare function getItem(client: PoolClient, companyId: string, id: string): Promise<ItemRecord>;
/** T-1302: batched item read for a module that snapshots items onto its own lines. Unknown ids are absent. Server-internal: carries rates, never send as is. */
export declare function getItemsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<ItemRecord[]>;
export declare function createItem(client: PoolClient, companyId: string, body: CreateItemBody, actor: Actor): Promise<ItemRecord>;
export interface ItemChangeContext {
    client: PoolClient;
    companyId: string;
    actor: Actor;
}
export interface ItemChange {
    existing: ItemRecord;
    /** Only the fields this change sets (and that differ from `existing`). */
    itemType?: 'goods' | 'service';
    status?: MasterStatusValue;
    openingStock?: string;
    openingStockRate?: string;
}
export type ItemChangeGuard = (ctx: ItemChangeContext, change: ItemChange) => Promise<void>;
export declare function registerItemChangeGuard(guard: ItemChangeGuard): void;
/** T-1201: the fields the stock module needs, for many items in one query. Unknown ids are simply absent. */
export interface StockItem {
    id: string;
    name: string;
    code: string | null;
    unit: string;
    itemType: 'goods' | 'service';
    status: 'active' | 'inactive';
    openingStock: string;
    openingStockRate: string;
    reorderLevel: string;
}
/** T-1203: the whole goods catalogue for stock reports (name order); `search` matches name or code. */
export declare function listGoodsForStock(client: PoolClient, companyId: string, search?: string): Promise<StockItem[]>;
export declare function getStockItems(client: PoolClient, companyId: string, ids: string[]): Promise<StockItem[]>;
export declare function updateItem(client: PoolClient, companyId: string, id: string, body: UpdateItemBody, actor: Actor): Promise<ItemRecord>;
export declare function setItemStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<ItemRecord>;
/**
 * T-0402 — read-only helper for the Statement Engine: the active parties'
 * names, so it can auto-link a detected counterparty to an EXACT normalised
 * match without importing this module's repository (HANDOFF §3.1, §9.12).
 */
export declare function listPartyNamesForMatching(client: PoolClient, companyId: string): Promise<Array<{
    id: string;
    name: string;
    legalName: string | null;
}>>;
/** T-1505: active supplier and both-type parties (id, names, GSTIN) for matching a receipt's vendor. Read-only. */
export declare function listSuppliersForMatching(client: PoolClient, companyId: string): Promise<partiesRepo.SupplierMatchRow[]>;
export declare function listBankAccounts(client: PoolClient, companyId: string, query: ListBankAccountsQuery): Promise<Paginated<BankAccountResponse>>;
export declare function getBankAccount(client: PoolClient, companyId: string, id: string): Promise<BankAccountResponse>;
export declare function createBankAccount(client: PoolClient, companyId: string, body: CreateBankAccountBody, actor: Actor): Promise<BankAccountResponse>;
export declare function updateBankAccount(client: PoolClient, companyId: string, id: string, body: UpdateBankAccountBody, actor: Actor): Promise<BankAccountResponse>;
export declare function setBankAccountStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<BankAccountResponse>;
export declare function listTaxRates(client: PoolClient, companyId: string, query: ListTaxRatesQuery): Promise<Paginated<TaxRateResponse>>;
export declare function getTaxRate(client: PoolClient, companyId: string, id: string): Promise<TaxRateResponse>;
export declare function createTaxRate(client: PoolClient, companyId: string, body: CreateTaxRateBody, actor: Actor): Promise<TaxRateResponse>;
/** T-1302: batched tax-rate read. Unknown ids are absent. */
export declare function getTaxRatesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<TaxRateResponse[]>;
export declare function updateTaxRate(client: PoolClient, companyId: string, id: string, body: UpdateTaxRateBody, actor: Actor): Promise<TaxRateResponse>;
export declare function setTaxRateStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<TaxRateResponse>;
export declare function listHsnCodes(client: PoolClient, companyId: string, query: ListHsnCodesQuery): Promise<Paginated<HsnCodeResponse>>;
export declare function getHsnCode(client: PoolClient, companyId: string, id: string): Promise<HsnCodeResponse>;
export declare function createHsnCode(client: PoolClient, companyId: string, body: CreateHsnCodeBody, actor: Actor): Promise<HsnCodeResponse>;
export declare function updateHsnCode(client: PoolClient, companyId: string, id: string, body: UpdateHsnCodeBody, actor: Actor): Promise<HsnCodeResponse>;
export declare function setHsnCodeStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<HsnCodeResponse>;
export declare function listExpenseCategories(client: PoolClient, companyId: string, query: ListExpenseCategoriesQuery): Promise<Paginated<ExpenseCategoryResponse>>;
export declare function getExpenseCategory(client: PoolClient, companyId: string, id: string): Promise<ExpenseCategoryResponse>;
export declare function createExpenseCategory(client: PoolClient, companyId: string, body: CreateExpenseCategoryBody, actor: Actor): Promise<ExpenseCategoryResponse>;
export declare function updateExpenseCategory(client: PoolClient, companyId: string, id: string, body: UpdateExpenseCategoryBody, actor: Actor): Promise<ExpenseCategoryResponse>;
export declare function setExpenseCategoryStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<ExpenseCategoryResponse>;
export interface ProvisionCounts {
    ledgerGroups: number;
    ledgers: number;
    taxRates: number;
    expenseCategories: number;
}
/**
 * Idempotent — every insert is an upsert-with-RETURNING against the
 * `(company_id, lower(name))` unique index, safe to call twice (T-0301 AC 6).
 *
 * MUST run inside `tenancy.service.ts`'s `createCompany`, inside the
 * existing `withTemporaryScope(...)` callback, after `setSessionVars(...,
 * companyId: company.id, ...)` — outside that block the caller's restored
 * session has `app.company_id = null` and every insert fails the `WITH
 * CHECK` (the identical shape of the T-0210 audit-FK bug). Do not open a
 * second transaction here; `client` is the SAME connection/transaction the
 * caller is already inside.
 */
export declare function provisionCompanyDefaults(client: PoolClient, companyId: string, actor?: Actor): Promise<ProvisionCounts>;
export type PartyPostingTarget = partiesRepo.PartyPostingTargetRow;
export type BankAccountPostingTarget = bankAccountsRepo.BankAccountPostingTargetRow;
export type PartyByLedger = partiesRepo.PartyByLedgerRow;
/** T-4202 D6: the party that owns each control ledger (inverse of `getPartyPostingTargets`). Ledgers that belong to no party are simply missing. Read-only. */
export declare function getPartiesByLedgerIds(client: PoolClient, companyId: string, ledgerIds: string[]): Promise<PartyByLedger[]>;
/** T-4203: the parties that have a control ledger (all, or one), with that ledger. Read-only. */
export declare function listPartiesWithLedgers(client: PoolClient, companyId: string, partyId?: string): Promise<PartyByLedger[]>;
/** The control ledger of each party, for a module that posts against a party. Read-only; absent ids are simply missing. */
export declare function getPartyPostingTargets(client: PoolClient, companyId: string, partyIds: string[]): Promise<PartyPostingTarget[]>;
/** The ledger of each bank account, for a module that posts against a bank. Read-only. */
export declare function getBankAccountPostingTargets(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<BankAccountPostingTarget[]>;
/**
 * The public read the accounting module uses instead of reaching into the
 * ledger repository (HANDOFF §3.1, §9.12). Returns only the ledgers that
 * exist in this company; the caller reports the missing ones.
 */
export type PostingLedger = ledgersRepo.PostingLedgerRow;
export declare function getPostingLedgers(client: PoolClient, companyId: string, ledgerIds: string[]): Promise<PostingLedger[]>;
/** T-1503: active cash and bank ledgers (cash first, then banks by name), for a module that pays from them. Read-only. */
export type CashBankLedger = ledgersRepo.CashBankLedgerRow;
export declare function listCashBankLedgers(client: PoolClient, companyId: string): Promise<CashBankLedger[]>;
/** T-1503: expense categories by id (any status); ids that do not exist in this company are simply missing. Read-only. */
export declare function getExpenseCategoriesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<expenseCategoriesRepo.ExpenseCategoryRow[]>;
/** T-1503: every active expense category of the company, by name, capped. Read-only. */
export declare function listActiveExpenseCategories(client: PoolClient, companyId: string, cap?: number): Promise<expenseCategoriesRepo.ExpenseCategoryRow[]>;
/** `system_key -> group id` for this company (T-0801 D11). */
export declare function listSystemGroupIds(client: PoolClient, companyId: string): Promise<Record<string, string>>;
/** Public to the accounting module: ledgers joined to their group, with openings. Read-only. */
export type ReportLedger = ledgersRepo.ReportLedgerRow;
export type ReportGroup = ledgerGroupsRepo.ReportGroupRow;
export declare function listReportLedgers(client: PoolClient, companyId: string, ids?: string[]): Promise<ReportLedger[]>;
export declare function listReportGroups(client: PoolClient, companyId: string): Promise<ReportGroup[]>;
export type ReportParty = partiesRepo.ReportPartyRow;
/** T-1710: parties (active and inactive: an old balance outlives deactivation) for the outstanding reports and the statement/reminder tickets. Read-only. */
export declare function listPartiesForReports(client: PoolClient, companyId: string, filter?: {
    ids?: string[] | undefined;
    types?: Array<'customer' | 'supplier' | 'both'> | undefined;
}): Promise<ReportParty[]>;
