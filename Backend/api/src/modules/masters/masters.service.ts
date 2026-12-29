import { isSacCode, partyDetailProblems, type CostCentreResponse, type CreateCostCentreBody, type CreateItemGroupBody, type ItemGroupResponse, type ListItemGroupsQuery, type UpdateItemGroupBody, type ItemTracking, type ListCostCentresQuery, type Paginated, type PartyType, type UpdateCostCentreBody } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as bankAccountsRepo from './masters.bank-accounts.repository.js';
import type { CreateBankAccountBody, BankAccountResponse, ListBankAccountsQuery, UpdateBankAccountBody } from './masters.bank-accounts.schema.js';
import * as costCentresRepo from './masters.cost-centres.repository.js';
import * as expenseCategoriesRepo from './masters.expense-categories.repository.js';
import type { CreateExpenseCategoryBody, ExpenseCategoryResponse, ListExpenseCategoriesQuery, UpdateExpenseCategoryBody } from './masters.expense-categories.schema.js';
import * as hsnCodesRepo from './masters.hsn-codes.repository.js';
import type { CreateHsnCodeBody, HsnCodeResponse, ListHsnCodesQuery, UpdateHsnCodeBody } from './masters.hsn-codes.schema.js';
import * as itemGroupsRepo from './masters.item-groups.repository.js';
import * as itemsRepo from './masters.items.repository.js';
import type { CreateItemBody, ItemRecord, ListItemsQuery, UpdateItemBody } from './masters.items.schema.js';
import * as ledgerGroupsRepo from './masters.ledger-groups.repository.js';
import type { CreateLedgerGroupBody, LedgerGroupResponse, ListLedgerGroupsQuery, UpdateLedgerGroupBody } from './masters.ledger-groups.schema.js';
import * as ledgersRepo from './masters.ledgers.repository.js';
import type { CreateLedgerBody, LedgerResponse, ListLedgersQuery, UpdateLedgerBody } from './masters.ledgers.schema.js';
import * as partiesRepo from './masters.parties.repository.js';
import type { CreatePartyBody, ListPartiesQuery, PartyResponse, UpdatePartyBody } from './masters.parties.schema.js';
import * as provisioningRepo from './masters.provisioning.repository.js';
import type { MasterStatusValue } from './masters.schema.js';
import * as taxRatesRepo from './masters.tax-rates.repository.js';
import type { CreateTaxRateBody, ListTaxRatesQuery, TaxRateResponse, UpdateTaxRateBody } from './masters.tax-rates.schema.js';
import type { MasterEntityType } from './masters.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import {
  BASE_LEDGER_DEFAULTS,
  EXPENSE_CATEGORY_DEFAULTS,
  LEDGER_GROUP_DEFAULTS,
  TAX_RATE_DEFAULTS,
  type SystemGroupKey,
} from '../../db/seeds/masters-defaults.js';
import { auditLockError } from '../accounting/accounting.errors.js';
import { recordOn } from '../audit/audit.service.js';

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

// ------------------------------------------------------------------ helpers

function toPaginated<T>(rows: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return { data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/**
 * Validates `sort` (`field:asc|desc`, already regex-checked by the shared
 * `listQuery` schema) against a per-resource whitelist and maps the
 * camelCase field name to its snake_case column — the only string ever
 * interpolated into an `ORDER BY` clause, and only after this check passes
 * (T-0301 AC 10, same rule T-0209 AC 8 established).
 */
function parseSort(sort: string | undefined, allowed: Record<string, string>, defaultField: string): { column: string; dir: 'asc' | 'desc' } {
  if (!sort) return { column: allowed[defaultField]!, dir: 'asc' };
  const [field, dir] = sort.split(':');
  const column = field ? allowed[field] : undefined;
  if (!column || (dir !== 'asc' && dir !== 'desc')) {
    throw new AppError(
      'REQUEST_SORT_FIELD_INVALID',
      { field: sort, allowed: Object.keys(allowed).join(', ') },
      { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
    );
  }
  return { column, dir };
}

/** The "already exists" reasons `uniqueGuarded` can raise (none carries params). */
type UniqueReason =
  | 'MASTERS_LEDGER_GROUP_NAME_TAKEN'
  | 'MASTERS_LEDGER_NAME_OR_CODE_TAKEN'
  | 'MASTERS_PARTY_NAME_TAKEN'
  | 'MASTERS_PARTY_LEDGER_NAME_TAKEN'
  | 'MASTERS_ITEM_NAME_OR_CODE_TAKEN'
  | 'MASTERS_ITEM_GROUP_NAME_TAKEN'
  | 'MASTERS_BANK_ACCOUNT_TAKEN'
  | 'MASTERS_BANK_ACCOUNT_LEDGER_NAME_TAKEN'
  | 'MASTERS_TAX_RATE_NAME_TAKEN'
  | 'MASTERS_HSN_CODE_TAKEN'
  | 'MASTERS_COST_CENTRE_NAME_TAKEN'
  | 'MASTERS_EXPENSE_CATEGORY_NAME_TAKEN'
  | 'MASTERS_EXPENSE_CATEGORY_LEDGER_NAME_TAKEN';

/**
 * Postgres unique_violation (23505) -> 409 CONFLICT. Every masters unique
 * index is `(company_id, lower(name))`-shaped (or the resource's own
 * equivalent), so a race-safe catch here is simpler and more correct than a
 * pre-check SELECT that could still lose a race.
 *
 * T-0311/WP-A/D6: `fields` names which field(s) the violated unique index
 * covers, so the UI can mark the right form control instead of a top-of-form
 * banner for every 409. Two shapes are accepted:
 *
 * - `string[]` — this call site's insert/update can only ever violate ONE
 *   unique index (e.g. `bank_accounts`' composite `(account_number, ifsc)`,
 *   or a plain `(company_id, lower(name))` index), so the field list is
 *   fixed regardless of which row the query touches.
 * - `Record<string, string[]>` — this call site's insert/update can violate
 *   more than one unique index (`ledgers` and `items` each carry a `name`
 *   index AND a `code` index), so the real Postgres `constraint` name on the
 *   23505 error (node-pg's `err.constraint`, populated from the violated
 *   index's own name — see `0006_masters.sql`) selects which field list to
 *   report. An unrecognised constraint name (e.g. `parties_ledger_id_key`,
 *   a structural 1:1 link, not a user-facing duplicate) falls through to a
 *   plain 409 with no `fields`, same as today.
 *
 * In-use and system-row 409s (thrown directly via `new AppError(...)` elsewhere
 * in this file, never through `uniqueGuarded`) are unaffected — they still
 * carry no `fields`.
 */
/**
 * T-0801 D8: the `ledgers_opening_lock_guard` trigger raises SQLSTATE `BKA02`
 * (DETAIL = the lock date) when an opening balance is created or changed once
 * the period lock has reached the books start date. Maps it to the typed 409.
 */
function throwIfPeriodLocked(err: unknown): void {
  if (err && typeof err === 'object' && (err as { code?: string }).code === 'BKA02') {
    const detail = (err as { detail?: string }).detail;
    throw new AppError('ACCOUNTING_PERIOD_LOCKED', { lockedThrough: detail ?? '' }, { cause: err });
  }
  if (err && typeof err === 'object' && (err as { code?: string }).code === 'BKA08') throw auditLockError((err as { detail?: string }).detail, err);
}

async function uniqueGuarded<T>(
  fn: () => Promise<T>,
  reason: UniqueReason,
  fields?: string[] | Record<string, string[]>,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throwIfPeriodLocked(err);
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505') {
      const constraint = (err as { constraint?: string }).constraint;
      const fieldNames = Array.isArray(fields) ? fields : fields && constraint ? fields[constraint] : undefined;
      // `fieldIssues` is keyed by field NAME with a list of issues per field,
      // whereas `fieldNames` above is just the list of field names the
      // violated index covers: build the shape here, once, not at every call site.
      const fieldIssues = fieldNames
        ? Object.fromEntries(fieldNames.map((name) => [name, [{ code: 'ALREADY_EXISTS' as const }]]))
        : undefined;
      throw new AppError(reason, undefined, fieldIssues ? { fieldIssues, cause: err } : { cause: err });
    }
    throw err;
  }
}

async function auditMaster(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  action: string,
  entityType: MasterEntityType,
  entityId: string,
  summary?: Record<string, unknown>,
): Promise<void> {
  // Use `recordOn(client, ...)`, transaction-bound — every masters mutation
  // writes a row and audits it in the SAME request transaction. The other,
  // concrete `AuditWriter` implementation this module deliberately never
  // calls opens its own, separate connection, which cannot see this
  // transaction's uncommitted insert (the exact FK violation T-0210 fixed
  // in `createCompany`; see `audit/audit.service.ts`'s own doc comment for
  // the full reasoning).
  await recordOn(
    client,
    {
      action,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType,
      entityId,
      ...(summary ? { summary } : {}),
    },
    actor,
  );
}

// ------------------------------------------------------------ ledger_groups

const LEDGER_GROUP_SORT: Record<string, string> = { name: 'name', nature: 'nature', createdAt: 'created_at' };
const MAX_GROUP_CHAIN_HOPS = 32;

/**
 * Resolves and validates a (prospective) parent: same-company existence
 * (RLS already hides a cross-company id, so a miss here is a genuine 404 —
 * T-0301), then walks the ancestor chain looking for `selfId` (a cycle) and
 * capping the walk at `MAX_GROUP_CHAIN_HOPS` (a chain that long is treated
 * as corrupt, not patiently walked forever). `selfId` is `null` on create —
 * a row that doesn't exist yet cannot be its own ancestor.
 */
async function resolveParentGroup(
  client: PoolClient,
  companyId: string,
  selfId: string | null,
  parentId: string,
): Promise<ledgerGroupsRepo.LedgerGroupRow> {
  if (selfId && parentId === selfId) {
    throw new AppError('MASTERS_LEDGER_GROUP_SELF_PARENT', undefined, { fieldIssues: { parentId: [{ code: 'SELF_REFERENCE' }] } });
  }
  const parent = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, parentId);
  if (!parent) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');

  let current: ledgerGroupsRepo.LedgerGroupRow | null = parent;
  let hops = 0;
  while (current) {
    if (selfId && current.id === selfId) {
      throw new AppError('MASTERS_LEDGER_GROUP_CYCLE', undefined, { fieldIssues: { parentId: [{ code: 'CYCLE' }] } });
    }
    if (!current.parentId) break;
    hops += 1;
    if (hops > MAX_GROUP_CHAIN_HOPS) {
      throw new AppError(
        'MASTERS_LEDGER_GROUP_CHAIN_TOO_DEEP',
        { max: MAX_GROUP_CHAIN_HOPS },
        { fieldIssues: { parentId: [{ code: 'CHAIN_TOO_DEEP', params: { max: MAX_GROUP_CHAIN_HOPS } }] } },
      );
    }
    current = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, current.parentId);
  }
  return parent;
}

function assertNatureMatchesParent(nature: string, parent: ledgerGroupsRepo.LedgerGroupRow): void {
  if (nature !== parent.nature) {
    throw new AppError(
      'MASTERS_LEDGER_GROUP_NATURE_MISMATCH',
      { parentNature: parent.nature },
      { fieldIssues: { nature: [{ code: 'NATURE_MUST_MATCH_PARENT', params: { parentNature: parent.nature } }] } },
    );
  }
}

export async function listLedgerGroups(client: PoolClient, companyId: string, query: ListLedgerGroupsQuery): Promise<Paginated<LedgerGroupResponse>> {
  const { column, dir } = parseSort(query.sort, LEDGER_GROUP_SORT, 'name');
  const { rows, total } = await ledgerGroupsRepo.listLedgerGroups(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.parentId !== undefined ? { parentId: query.parentId } : {}),
    ...(query.nature !== undefined ? { nature: query.nature } : {}),
    sortColumn: column as 'name' | 'nature' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getLedgerGroup(client: PoolClient, companyId: string, id: string): Promise<LedgerGroupResponse> {
  const row = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
  return row;
}

export async function createLedgerGroup(client: PoolClient, companyId: string, body: CreateLedgerGroupBody, actor: Actor): Promise<LedgerGroupResponse> {
  let parentId: string | null = null;
  if (body.parentId) {
    const parent = await resolveParentGroup(client, companyId, null, body.parentId);
    assertNatureMatchesParent(body.nature, parent);
    parentId = parent.id;
  }
  const created = await uniqueGuarded(
    () => ledgerGroupsRepo.insertLedgerGroup(client, { companyId, name: body.name, nature: body.nature, parentId, isSystem: false }),
    'MASTERS_LEDGER_GROUP_NAME_TAKEN',
    ['name'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger_group', created.id, { name: created.name });
  return created;
}

export async function updateLedgerGroup(
  client: PoolClient,
  companyId: string,
  id: string,
  body: UpdateLedgerGroupBody,
  actor: Actor,
): Promise<LedgerGroupResponse> {
  const existing = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');

  if (existing.isSystem) {
    if (body.nature !== undefined && body.nature !== existing.nature) {
      throw new AppError('MASTERS_LEDGER_GROUP_SYSTEM_NATURE_LOCKED');
    }
    if (body.parentId !== undefined && body.parentId !== existing.parentId) {
      throw new AppError('MASTERS_LEDGER_GROUP_SYSTEM_PARENT_LOCKED');
    }
  }

  const effectiveNature = body.nature ?? existing.nature;

  if (body.nature !== undefined && body.nature !== existing.nature) {
    // Sequential, not `Promise.all` — both queries share the request's single
    // per-request `PoolClient` (`request.pg`), and node-pg only supports one
    // in-flight query per client at a time (concurrent calls are deprecated
    // and will throw starting pg@9).
    const hasChildren = await ledgerGroupsRepo.hasChildGroups(client, companyId, id);
    const hasOwnLedgers = await ledgerGroupsRepo.hasLedgers(client, companyId, id);
    if (hasChildren || hasOwnLedgers) {
      throw new AppError('MASTERS_LEDGER_GROUP_NATURE_LOCKED');
    }
  }

  let parentId: string | null | undefined;
  if (body.parentId !== undefined) {
    if (body.parentId === null) {
      parentId = null;
    } else {
      const parent = await resolveParentGroup(client, companyId, id, body.parentId);
      assertNatureMatchesParent(effectiveNature, parent);
      parentId = parent.id;
    }
  } else if (body.nature !== undefined && existing.parentId) {
    // Nature changed but parent didn't — the existing parent must still match.
    const parent = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.parentId);
    if (parent) assertNatureMatchesParent(effectiveNature, parent);
  }

  const updated = await uniqueGuarded(
    () =>
      ledgerGroupsRepo.updateLedgerGroup(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.nature !== undefined ? { nature: body.nature } : {}),
        ...(parentId !== undefined ? { parentId } : {}),
      }),
    'MASTERS_LEDGER_GROUP_NAME_TAKEN',
    ['name'],
  );
  if (!updated) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'ledger_group', updated.id, { patch: body });
  return updated;
}

export async function setLedgerGroupStatus(
  client: PoolClient,
  companyId: string,
  id: string,
  status: MasterStatusValue,
  actor: Actor,
): Promise<LedgerGroupResponse> {
  const existing = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');

  if (status === 'inactive') {
    // Structural: a system ledger GROUP may never be deactivated (unlike the
    // other seven resources' system rows, which are freely deactivatable).
    if (existing.isSystem) throw new AppError('MASTERS_LEDGER_GROUP_SYSTEM_DEACTIVATE');
    // Sequential — see the comment on the same pattern in `updateLedgerGroup`.
    const hasChildren = await ledgerGroupsRepo.hasChildGroups(client, companyId, id, true);
    const hasOwnLedgers = await ledgerGroupsRepo.hasLedgers(client, companyId, id, true);
    if (hasChildren || hasOwnLedgers) {
      throw new AppError('MASTERS_LEDGER_GROUP_HAS_ACTIVE_CHILDREN');
    }
  } else if (existing.parentId) {
    const parent = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.parentId);
    if (parent && parent.status !== 'active') {
      throw new AppError('MASTERS_LEDGER_GROUP_PARENT_INACTIVE');
    }
  }

  const updated = await ledgerGroupsRepo.updateLedgerGroupStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'ledger_group', updated.id, { status });
  return updated;
}

// ------------------------------------------------------------------ ledgers

const LEDGER_SORT: Record<string, string> = { name: 'name', code: 'code', createdAt: 'created_at' };

/**
 * `ledgers` carries two unique indexes that a single insert/update can hit —
 * `ledgers_company_name_key` and the partial `ledgers_company_code_key`
 * (`0006_masters.sql`) — so `uniqueGuarded` needs the real constraint name
 * to pick which field(s) to report (T-0311/WP-A/D6).
 */
const LEDGER_UNIQUE_FIELDS: Record<string, string[]> = {
  ledgers_company_name_key: ['name'],
  ledgers_company_code_key: ['code'],
};

export async function listLedgers(client: PoolClient, companyId: string, query: ListLedgersQuery): Promise<Paginated<LedgerResponse>> {
  const { column, dir } = parseSort(query.sort, LEDGER_SORT, 'name');
  const { rows, total } = await ledgersRepo.listLedgers(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.groupId !== undefined ? { groupId: query.groupId } : {}),
    sortColumn: column as 'name' | 'code' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

/** T-1301: a ledger by exact (case-insensitive) name, or null. Read-only; for modules that adopt a ledger they rely on. */
export async function findLedgerByName(client: PoolClient, companyId: string, name: string): Promise<LedgerResponse | null> {
  return ledgersRepo.findLedgerByName(client, companyId, name);
}

export async function getLedger(client: PoolClient, companyId: string, id: string): Promise<LedgerResponse> {
  const row = await ledgersRepo.findLedgerById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
  return row;
}

/** T-1705: the non-cash flag is only meaningful on an expense ledger. */
function assertNonCashAllowed(groupNature: string): void {
  if (groupNature !== 'expense') {
    throw new AppError('MASTERS_LEDGER_NON_CASH_NOT_EXPENSE', undefined, { fieldIssues: { isNonCashExpense: [{ code: 'NOT_ALLOWED' }] } });
  }
}

/**
 * `opts.isSystem` is for a module that provisions a ledger it relies on
 * (accounting's ledger defaults, T-1301 D7); the HTTP path never sets it.
 */
export async function createLedger(
  client: PoolClient,
  companyId: string,
  body: CreateLedgerBody,
  actor: Actor,
  opts: { isSystem?: boolean } = {},
): Promise<LedgerResponse> {
  const group = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, body.groupId);
  if (!group) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
  if (body.isNonCashExpense === true) assertNonCashAllowed(group.nature);
  const created = await uniqueGuarded(
    () =>
      ledgersRepo.insertLedger(client, {
        companyId,
        name: body.name,
        code: body.code ?? null,
        groupId: group.id,
        openingBalance: body.openingBalance ?? '0',
        openingDrCr: body.openingDrCr ?? 'dr',
        isSystem: opts.isSystem === true,
        ...(body.isNonCashExpense === true ? { isNonCashExpense: true } : {}),
        alias: body.alias ?? null,
      }),
    'MASTERS_LEDGER_NAME_OR_CODE_TAKEN',
    LEDGER_UNIQUE_FIELDS,
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', created.id, {
    name: created.name,
    ...(created.isNonCashExpense ? { isNonCashExpense: true } : {}),
  });
  return created;
}

export async function updateLedger(client: PoolClient, companyId: string, id: string, body: UpdateLedgerBody, actor: Actor): Promise<LedgerResponse> {
  const existing = await ledgersRepo.findLedgerById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_LEDGER_NOT_FOUND');

  let groupId: string | undefined;
  if (body.groupId !== undefined && body.groupId !== existing.groupId) {
    const newGroup = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, body.groupId);
    if (!newGroup) throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    const currentGroup = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.groupId);
    if (currentGroup && currentGroup.nature !== newGroup.nature) {
      // Documented constraint (T-0301): once T-0302's voucher engine exists,
      // moving a ledger to a different-nature group mid-life would corrupt
      // any balance already posted against it. Rejected outright for now.
      throw new AppError('MASTERS_LEDGER_NATURE_MISMATCH');
    }
    groupId = newGroup.id;
  }

  // T-1705: the flag needs an expense group (after any group change in this request). A nature-preserving move keeps it.
  const effectiveFlag = body.isNonCashExpense ?? existing.isNonCashExpense;
  if (effectiveFlag && (body.isNonCashExpense !== undefined || groupId !== undefined)) {
    const g = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, groupId ?? existing.groupId);
    if (g) assertNonCashAllowed(g.nature);
  }

  const updated = await uniqueGuarded(
    () =>
      ledgersRepo.updateLedger(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(groupId !== undefined ? { groupId } : {}),
        ...(body.openingBalance !== undefined ? { openingBalance: body.openingBalance } : {}),
        ...(body.openingDrCr !== undefined ? { openingDrCr: body.openingDrCr } : {}),
        ...(body.isNonCashExpense !== undefined ? { isNonCashExpense: body.isNonCashExpense } : {}),
        ...(body.alias !== undefined ? { alias: body.alias } : {}),
      }),
    'MASTERS_LEDGER_NAME_OR_CODE_TAKEN',
    LEDGER_UNIQUE_FIELDS,
  );
  if (!updated) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'ledger', updated.id, { patch: body });
  return updated;
}

export async function setLedgerStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<LedgerResponse> {
  const existing = await ledgersRepo.findLedgerById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_LEDGER_NOT_FOUND');

  if (status === 'inactive') {
    // Cash, Sales, the GST ledgers and the like: the app itself posts to these.
    if (existing.isSystem) throw new AppError('MASTERS_LEDGER_SYSTEM_DEACTIVATE');
    // Sequential — see the comment on the same pattern in `updateLedgerGroup`.
    const isPartyLedger = await ledgersRepo.isControlLedgerOf(client, companyId, id, 'parties', true);
    const isBankLedger = await ledgersRepo.isControlLedgerOf(client, companyId, id, 'bank_accounts', true);
    const isExpenseLedger = await ledgersRepo.isControlLedgerOf(client, companyId, id, 'expense_categories', true);
    if (isPartyLedger || isBankLedger || isExpenseLedger) {
      throw new AppError('MASTERS_LEDGER_IS_CONTROL_LEDGER');
    }
  } else {
    const group = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.groupId);
    if (group && group.status !== 'active') {
      throw new AppError('MASTERS_LEDGER_GROUP_INACTIVE');
    }
  }

  const updated = await ledgersRepo.updateLedgerStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'ledger', updated.id, { status });
  return updated;
}

// ------------------------------------------------------------------ parties

const PARTY_SORT: Record<string, string> = { name: 'name', createdAt: 'created_at' };

/** GSTIN's first two characters must equal the state code — a structural property of a GSTIN, not a tax rule (T-0301). */
function assertGstinMatchesState(gstin: string | null | undefined, stateCode: string | null | undefined): void {
  if (!gstin || !stateCode) return;
  if (gstin.slice(0, 2) !== stateCode) {
    throw new AppError('MASTERS_PARTY_GSTIN_STATE_MISMATCH', undefined, {
      fieldIssues: { gstin: [{ code: 'GSTIN_STATE_MISMATCH' }], stateCode: [{ code: 'GSTIN_STATE_MISMATCH' }] },
    });
  }
}

function assertPartyDetailsAgree(party: Parameters<typeof partyDetailProblems>[0]): void {
  const problems = partyDetailProblems(party);
  if (problems.length === 0) return;
  throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: Object.fromEntries(problems.map((p) => [p.field, [{ code: p.code }]])) });
}

/**
 * Customer -> Sundry Debtors, supplier -> Sundry Creditors, "both" ->
 * Sundry Debtors (the receivable side; a "both" party still nets against
 * one control ledger and Debtors is the more common net position for a
 * counterparty a company both sells to and buys from — T-0301, not a PRD
 * rule, a service-level default).
 */
function controlGroupKeyForPartyType(partyType: string): SystemGroupKey {
  return partyType === 'supplier' ? 'sundry_creditors' : 'sundry_debtors';
}

/** T-0801 D11: found by the stable `system_key`, because a user may rename a system group. */
async function requireSystemGroup(client: PoolClient, companyId: string, key: SystemGroupKey): Promise<ledgerGroupsRepo.LedgerGroupRow> {
  const group = await ledgerGroupsRepo.findLedgerGroupBySystemKey(client, companyId, key);
  if (!group) {
    throw new AppError('MASTERS_SYSTEM_GROUP_MISSING', { name: key });
  }
  return group;
}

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

const partyChangeGuards: PartyChangeGuard[] = [];

export function registerPartyChangeGuard(guard: PartyChangeGuard): void {
  if (!partyChangeGuards.includes(guard)) partyChangeGuards.push(guard);
}

async function runPartyChangeGuards(ctx: PartyChangeContext, change: PartyChange): Promise<void> {
  for (const guard of partyChangeGuards) await guard(ctx, change);
}

export async function listParties(client: PoolClient, companyId: string, query: ListPartiesQuery): Promise<Paginated<PartyResponse>> {
  const { column, dir } = parseSort(query.sort, PARTY_SORT, 'name');
  const { rows, total } = await partiesRepo.listParties(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.type !== undefined ? { type: query.type } : {}),
    sortColumn: column as 'name' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getParty(client: PoolClient, companyId: string, id: string): Promise<PartyResponse> {
  const row = await partiesRepo.findPartyById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_PARTY_NOT_FOUND');
  return row;
}

export async function createParty(client: PoolClient, companyId: string, body: CreatePartyBody, actor: Actor): Promise<PartyResponse> {
  assertGstinMatchesState(body.gstin, body.stateCode);
  assertPartyDetailsAgree(body);

  const group = await requireSystemGroup(client, companyId, controlGroupKeyForPartyType(body.partyType));

  const ledger = await uniqueGuarded(
    () =>
      ledgersRepo.insertLedger(client, {
        companyId,
        name: body.name,
        code: null,
        groupId: group.id,
        openingBalance: body.openingBalance ?? '0',
        openingDrCr: body.openingDrCr ?? 'dr',
        isSystem: false,
      }),
    'MASTERS_PARTY_LEDGER_NAME_TAKEN',
    ['name'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', ledger.id, { name: ledger.name, autoCreatedFor: 'party' });

  const party = await uniqueGuarded(
    () =>
      partiesRepo.insertParty(client, {
        companyId,
        name: body.name,
        partyType: body.partyType,
        legalName: body.legalName ?? null,
        gstin: body.gstin ?? null,
        pan: body.pan ?? null,
        stateCode: body.stateCode,
        phone: body.phone ?? null,
        email: body.email ?? null,
        addressLine1: body.addressLine1 ?? null,
        addressLine2: body.addressLine2 ?? null,
        city: body.city ?? null,
        pincode: body.pincode ?? null,
        creditDays: body.creditDays ?? null,
        creditLimit: body.creditLimit ?? null,
        ledgerId: ledger.id,
        alias: body.alias ?? null,
        uin: body.uin ?? null,
        cin: body.cin ?? null,
        udyamNumber: body.udyamNumber ?? null,
        bankName: body.bankName ?? null,
        bankAccountNumber: body.bankAccountNumber ?? null,
        bankIfsc: body.bankIfsc ?? null,
      }),
    'MASTERS_PARTY_NAME_TAKEN',
    ['name'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'party', party.id, { name: party.name });
  return party;
}

export async function updateParty(client: PoolClient, companyId: string, id: string, body: UpdatePartyBody, actor: Actor): Promise<PartyResponse> {
  const existing = await partiesRepo.findPartyById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_PARTY_NOT_FOUND');

  const effectiveGstin = body.gstin !== undefined ? body.gstin : existing.gstin;
  const effectiveStateCode = body.stateCode !== undefined ? body.stateCode : existing.stateCode;
  assertGstinMatchesState(effectiveGstin, effectiveStateCode);
  // Only when one of them changes, so an old party with a mistake in it can still be renamed.
  if (body.gstin !== undefined || body.pan !== undefined) {
    assertPartyDetailsAgree({ gstin: effectiveGstin, pan: body.pan !== undefined ? body.pan : existing.pan });
  }
  if (body.pincode !== undefined || body.stateCode !== undefined) {
    assertPartyDetailsAgree({ stateCode: effectiveStateCode, pincode: body.pincode !== undefined ? body.pincode : existing.pincode });
  }

  if (body.partyType !== undefined && body.partyType !== existing.partyType) {
    await runPartyChangeGuards({ client, companyId, actor }, { existing, partyType: body.partyType });
  }

  // The control ledger is the single source of truth for opening balance
  // (2026-08-27 architect decision, T-0301 addendum) — `parties` has no
  // such columns. When the body touches either field, write it onto the
  // linked ledger, in this same transaction, before re-reading the party.
  if (body.openingBalance !== undefined || body.openingDrCr !== undefined) {
    if (!existing.ledgerId) {
      throw new AppError('MASTERS_PARTY_NO_CONTROL_LEDGER');
    }
    const ledgerId = existing.ledgerId;
    try {
      await ledgersRepo.updateLedger(client, companyId, ledgerId, {
        ...(body.openingBalance !== undefined ? { openingBalance: body.openingBalance } : {}),
        ...(body.openingDrCr !== undefined ? { openingDrCr: body.openingDrCr } : {}),
      });
    } catch (err) {
      throwIfPeriodLocked(err);
      throw err;
    }
  }

  const updated = await uniqueGuarded(
    () =>
      partiesRepo.updateParty(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.partyType !== undefined ? { partyType: body.partyType } : {}),
        ...(body.legalName !== undefined ? { legalName: body.legalName } : {}),
        ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
        ...(body.pan !== undefined ? { pan: body.pan } : {}),
        ...(body.stateCode !== undefined ? { stateCode: body.stateCode } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.addressLine1 !== undefined ? { addressLine1: body.addressLine1 } : {}),
        ...(body.addressLine2 !== undefined ? { addressLine2: body.addressLine2 } : {}),
        ...(body.city !== undefined ? { city: body.city } : {}),
        ...(body.pincode !== undefined ? { pincode: body.pincode } : {}),
        ...(body.creditDays !== undefined ? { creditDays: body.creditDays } : {}),
        ...(body.creditLimit !== undefined ? { creditLimit: body.creditLimit } : {}),
        ...(body.alias !== undefined ? { alias: body.alias } : {}),
        ...(body.uin !== undefined ? { uin: body.uin } : {}),
        ...(body.cin !== undefined ? { cin: body.cin } : {}),
        ...(body.udyamNumber !== undefined ? { udyamNumber: body.udyamNumber } : {}),
        ...(body.bankName !== undefined ? { bankName: body.bankName } : {}),
        ...(body.bankAccountNumber !== undefined ? { bankAccountNumber: body.bankAccountNumber } : {}),
        ...(body.bankIfsc !== undefined ? { bankIfsc: body.bankIfsc } : {}),
      }),
    'MASTERS_PARTY_NAME_TAKEN',
    ['name'],
  );
  if (!updated) throw new AppError('MASTERS_PARTY_NOT_FOUND');
  // One `masters.updated` audit row for the party entity — the ledger
  // write above is part of this same mutation, not a separate edit
  // (T-0301 addendum item 6). `body.patch` already carries the changed
  // opening balance/dr-cr when present.
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'party', updated.id, { patch: body });
  return updated;
}

export async function setPartyStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<PartyResponse> {
  const existing = await partiesRepo.findPartyById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_PARTY_NOT_FOUND');

  if (status === 'active' && existing.ledgerId) {
    const ledger = await ledgersRepo.findLedgerById(client, companyId, existing.ledgerId);
    if (ledger && ledger.status !== 'active') {
      throw new AppError('MASTERS_PARTY_CONTROL_LEDGER_INACTIVE');
    }
  }

  const updated = await partiesRepo.updatePartyStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_PARTY_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'party', updated.id, { status });
  return updated;
}

// --------------------------------------------------------------------- items

const ITEM_SORT: Record<string, string> = { name: 'name', code: 'code', createdAt: 'created_at' };

/** Same two-index shape as `ledgers` — see `LEDGER_UNIQUE_FIELDS` (T-0311/WP-A/D6). */
const ITEM_UNIQUE_FIELDS: Record<string, string[]> = {
  items_company_name_key: ['name'],
  items_company_code_key: ['code'],
  items_company_barcode_key: ['barcode'],
  items_company_alt_barcode_key: ['altBarcode'],
};

/** Only goods come in batches or with serial numbers. */
function assertItemTracking(itemType: string, tracking: ItemTracking | undefined): void {
  if (itemType !== 'goods' && tracking && tracking !== 'none') {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { tracking: [{ code: 'NOT_ALLOWED' }] } });
  }
}

/** `hsnCode` is required for goods. A service may keep its SAC there (it starts with 99), never an HSN — checked against the EFFECTIVE type/code so create and update agree. */
function assertItemHsnRule(itemType: string, hsnCode: string | null | undefined): void {
  if (itemType === 'goods' && !hsnCode) {
    throw new AppError('MASTERS_ITEM_HSN_REQUIRED', undefined, { fieldIssues: { hsnCode: [{ code: 'HSN_REQUIRED_FOR_GOODS' }] } });
  }
  if (itemType === 'service' && hsnCode && !isSacCode(hsnCode)) {
    throw new AppError('MASTERS_ITEM_HSN_NOT_ALLOWED', undefined, { fieldIssues: { hsnCode: [{ code: 'HSN_NOT_ALLOWED_FOR_SERVICE' }] } });
  }
}

type ItemDetails = Pick<
  ItemRecord,
  'unit' | 'groupId' | 'categoryId' | 'barcode' | 'altUnit' | 'altUnitFactor' | 'altBarcode' | 'schemeBuyQuantity' | 'schemeFreeQuantity'
>;

const itemIssue = (field: string, code: 'REQUIRED' | 'NOT_FOUND' | 'ALREADY_EXISTS' | 'SAME_AS_UNIT'): AppError =>
  new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [field]: [{ code }] } });

/** T-6601: the rules that need the whole item, so create and update agree. `id` is the item itself when it exists. */
async function assertItemDetails(client: PoolClient, companyId: string, item: ItemDetails, id: string | null): Promise<void> {
  const pair = (a: keyof ItemDetails, b: keyof ItemDetails): void => {
    if (item[a] !== null && item[b] === null) throw itemIssue(b, 'REQUIRED');
    if (item[a] === null && item[b] !== null) throw itemIssue(a, 'REQUIRED');
  };
  pair('altUnit', 'altUnitFactor');
  pair('schemeBuyQuantity', 'schemeFreeQuantity');
  if (item.altUnit !== null && item.altUnit === item.unit) throw itemIssue('altUnit', 'SAME_AS_UNIT');
  if (item.altBarcode !== null && item.altUnit === null) throw itemIssue('altUnit', 'REQUIRED');

  const wanted = [['groupId', 'group'] as const, ['categoryId', 'category'] as const].filter(([field]) => item[field] !== null);
  const groups = new Map((await itemGroupsRepo.findItemGroupsByIds(client, companyId, wanted.map(([field]) => item[field]!))).map((g) => [g.id, g]));
  for (const [field, kind] of wanted) if (groups.get(item[field]!)?.kind !== kind) throw itemIssue(field, 'NOT_FOUND');

  // One number never means two things: not on another item, and not both the piece and the box of this one.
  if (item.barcode !== null && item.barcode === item.altBarcode) throw itemIssue('altBarcode', 'ALREADY_EXISTS');
  const codes = [item.barcode, item.altBarcode].filter((c): c is string => c !== null);
  for (const other of await itemsRepo.findItemsByBarcodes(client, companyId, codes)) {
    if (other.id === id) continue;
    throw itemIssue(item.barcode !== null && [other.barcode, other.altBarcode].includes(item.barcode) ? 'barcode' : 'altBarcode', 'ALREADY_EXISTS');
  }
}

const DETAIL_KEYS = [
  'alias', 'barcode', 'description', 'groupId', 'categoryId', 'maxStock', 'altUnit', 'altUnitFactor', 'altBarcode', 'schemeBuyQuantity', 'schemeFreeQuantity',
] as const satisfies ReadonlyArray<keyof itemsRepo.ItemDetailColumns>;

/** The details a request names; one it leaves out is not touched. */
function itemDetailsOf(body: Pick<UpdateItemBody, (typeof DETAIL_KEYS)[number]>): Partial<itemsRepo.ItemDetailColumns> {
  return Object.fromEntries(DETAIL_KEYS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
}

const NO_ITEM_DETAILS = {
  groupId: null, categoryId: null, barcode: null, altUnit: null, altUnitFactor: null, altBarcode: null, schemeBuyQuantity: null, schemeFreeQuantity: null,
};

/** T-6604: items carrying one of these barcodes, on the piece or on the box, any status. */
export async function getItemsByBarcodes(client: PoolClient, companyId: string, codes: string[]): Promise<ItemRecord[]> {
  return itemsRepo.findItemsByBarcodes(client, companyId, codes);
}

/** T-6604: the items a weighing scale's item number can mean, the best match first. */
export async function getItemsByNumber(client: PoolClient, companyId: string, number: string): Promise<ItemRecord[]> {
  return itemsRepo.findItemsByNumber(client, companyId, number);
}

export async function listItems(client: PoolClient, companyId: string, query: ListItemsQuery): Promise<Paginated<ItemRecord>> {
  const { column, dir } = parseSort(query.sort, ITEM_SORT, 'name');
  const { rows, total } = await itemsRepo.listItems(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.itemType !== undefined ? { itemType: query.itemType } : {}),
    ...(query.taxRateId !== undefined ? { taxRateId: query.taxRateId } : {}),
    ...(query.groupId !== undefined ? { groupId: query.groupId } : {}),
    ...(query.categoryId !== undefined ? { categoryId: query.categoryId } : {}),
    sortColumn: column as 'name' | 'code' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getItem(client: PoolClient, companyId: string, id: string): Promise<ItemRecord> {
  const row = await itemsRepo.findItemById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_ITEM_NOT_FOUND');
  return row;
}

/** T-1302: batched item read for a module that snapshots items onto its own lines. Unknown ids are absent. Server-internal: carries rates, never send as is. */
export async function getItemsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<ItemRecord[]> {
  return itemsRepo.findItemsByIds(client, companyId, [...new Set(ids)]);
}

/** `opts.allowMissingHsn`: old books often carry no HSN (M15 import). The item is created and the next edit asks for it. */
export async function createItem(
  client: PoolClient,
  companyId: string,
  body: CreateItemBody,
  actor: Actor,
  opts: { allowMissingHsn?: boolean } = {},
): Promise<ItemRecord> {
  if (body.hsnCode || !opts.allowMissingHsn) assertItemHsnRule(body.itemType, body.hsnCode);
  assertItemTracking(body.itemType, body.tracking);
  if (body.taxRateId) {
    const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.taxRateId);
    if (!rate) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  }
  const details = itemDetailsOf(body);
  await assertItemDetails(client, companyId, { ...NO_ITEM_DETAILS, ...details, unit: body.unit }, null);
  const created = await uniqueGuarded(
    () =>
      itemsRepo.insertItem(client, {
        companyId,
        name: body.name,
        code: body.code ?? null,
        itemType: body.itemType,
        unit: body.unit,
        hsnCode: body.hsnCode ?? null,
        taxRateId: body.taxRateId ?? null,
        saleRate: body.saleRate ?? '0',
        purchaseRate: body.purchaseRate ?? '0',
        openingStock: body.openingStock ?? '0',
        openingStockRate: body.openingStockRate ?? '0',
        reorderLevel: body.reorderLevel ?? '0',
        tracking: body.tracking ?? 'none',
        tracksExpiry: body.tracksExpiry ?? false,
        ...details,
      }),
    'MASTERS_ITEM_NAME_OR_CODE_TAKEN',
    ITEM_UNIQUE_FIELDS,
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'item', created.id, { name: created.name });
  return created;
}

/**
 * T-1201 D12: a module that holds records about an item (inventory) registers a
 * guard that may refuse a change to it. A registry, because masters -> inventory
 * -> masters would be a cycle. Guards run before the write, inside the caller's
 * transaction, and throw an `AppError` to refuse.
 */
function sameDecimal(a: string, b: string): boolean {
  return new Decimal(a).equals(new Decimal(b));
}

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
  tracking?: ItemTracking;
}
export type ItemChangeGuard = (ctx: ItemChangeContext, change: ItemChange) => Promise<void>;

const itemChangeGuards: ItemChangeGuard[] = [];

export function registerItemChangeGuard(guard: ItemChangeGuard): void {
  if (!itemChangeGuards.includes(guard)) itemChangeGuards.push(guard);
}

async function runItemChangeGuards(ctx: ItemChangeContext, change: ItemChange): Promise<void> {
  for (const guard of itemChangeGuards) await guard(ctx, change);
}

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
  tracking: ItemTracking;
  tracksExpiry: boolean;
  alias: string | null;
  barcode: string | null;
  groupId: string | null;
  groupName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  maxStock: string;
  altUnit: string | null;
  altUnitFactor: string | null;
}

/** T-1203: the whole goods catalogue for stock reports (name order); `search` matches name or code. */
export async function listGoodsForStock(client: PoolClient, companyId: string, search?: string): Promise<StockItem[]> {
  const rows = await itemsRepo.listGoodsItems(client, companyId, search ?? null);
  return rows.map(toStockItem);
}

export async function getStockItems(client: PoolClient, companyId: string, ids: string[]): Promise<StockItem[]> {
  const rows = await itemsRepo.findItemsByIds(client, companyId, [...new Set(ids)]);
  return rows.map(toStockItem);
}

function toStockItem(r: itemsRepo.ItemRow): StockItem {
  return {
    id: r.id,
    name: r.name,
    code: r.code,
    unit: r.unit,
    itemType: r.itemType,
    status: r.status,
    openingStock: r.openingStock,
    openingStockRate: r.openingStockRate,
    reorderLevel: r.reorderLevel,
    tracking: r.tracking,
    tracksExpiry: r.tracksExpiry,
    alias: r.alias,
    barcode: r.barcode,
    groupId: r.groupId,
    groupName: r.groupName,
    categoryId: r.categoryId,
    categoryName: r.categoryName,
    maxStock: r.maxStock,
    altUnit: r.altUnit,
    altUnitFactor: r.altUnitFactor,
  };
}

export async function updateItem(
  client: PoolClient,
  companyId: string,
  id: string,
  body: UpdateItemBody,
  actor: Actor,
  opts: { allowMissingHsn?: boolean } = {},
): Promise<ItemRecord> {
  const existing = await itemsRepo.findItemById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_ITEM_NOT_FOUND');

  const effectiveItemType = body.itemType ?? existing.itemType;
  const effectiveHsnCode = body.hsnCode !== undefined ? body.hsnCode : existing.hsnCode;
  if (effectiveHsnCode || !opts.allowMissingHsn) assertItemHsnRule(effectiveItemType, effectiveHsnCode);
  assertItemTracking(effectiveItemType, body.tracking ?? existing.tracking);

  if (body.taxRateId) {
    const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.taxRateId);
    if (!rate) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  }

  const details = itemDetailsOf(body);
  // Taking the second unit away takes its number and its barcode with it.
  if (details.altUnit === null) Object.assign(details, { altUnitFactor: null, altBarcode: null });
  await assertItemDetails(client, companyId, { ...existing, ...details, unit: body.unit ?? existing.unit }, id);

  await runItemChangeGuards(
    { client, companyId, actor },
    {
      existing,
      ...(body.itemType !== undefined && body.itemType !== existing.itemType ? { itemType: body.itemType } : {}),
      ...(body.openingStock !== undefined && !sameDecimal(body.openingStock, existing.openingStock) ? { openingStock: body.openingStock } : {}),
      ...(body.openingStockRate !== undefined && !sameDecimal(body.openingStockRate, existing.openingStockRate)
        ? { openingStockRate: body.openingStockRate }
        : {}),
      ...(body.tracking !== undefined && body.tracking !== existing.tracking ? { tracking: body.tracking } : {}),
    },
  );

  const updated = await uniqueGuarded(
    () =>
      itemsRepo.updateItem(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.itemType !== undefined ? { itemType: body.itemType } : {}),
        ...(body.unit !== undefined ? { unit: body.unit } : {}),
        ...(body.hsnCode !== undefined ? { hsnCode: body.hsnCode } : {}),
        ...(body.taxRateId !== undefined ? { taxRateId: body.taxRateId } : {}),
        ...(body.saleRate !== undefined ? { saleRate: body.saleRate } : {}),
        ...(body.purchaseRate !== undefined ? { purchaseRate: body.purchaseRate } : {}),
        ...(body.openingStock !== undefined ? { openingStock: body.openingStock } : {}),
        ...(body.openingStockRate !== undefined ? { openingStockRate: body.openingStockRate } : {}),
        ...(body.reorderLevel !== undefined ? { reorderLevel: body.reorderLevel } : {}),
        ...(body.tracking !== undefined ? { tracking: body.tracking } : {}),
        ...(body.tracksExpiry !== undefined ? { tracksExpiry: body.tracksExpiry } : {}),
        ...details,
      }),
    'MASTERS_ITEM_NAME_OR_CODE_TAKEN',
    ITEM_UNIQUE_FIELDS,
  );
  if (!updated) throw new AppError('MASTERS_ITEM_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'item', updated.id, { patch: body });
  return updated;
}

export async function setItemStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<ItemRecord> {
  const existing = await itemsRepo.findItemById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_ITEM_NOT_FOUND');

  if (status === 'active' && existing.taxRateId) {
    const rate = await taxRatesRepo.findTaxRateById(client, companyId, existing.taxRateId);
    if (rate && rate.status !== 'active') throw new AppError('MASTERS_ITEM_TAX_RATE_INACTIVE');
  }

  if (status !== existing.status) await runItemChangeGuards({ client, companyId, actor }, { existing, status });

  const updated = await itemsRepo.updateItemStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_ITEM_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'item', updated.id, { status });
  return updated;
}

/**
 * T-0402 — read-only helper for the Statement Engine: the active parties'
 * names, so it can auto-link a detected counterparty to an EXACT normalised
 * match without importing this module's repository (HANDOFF §3.1, §9.12).
 */
export async function listPartyNamesForMatching(
  client: PoolClient,
  companyId: string,
): Promise<Array<{ id: string; name: string; legalName: string | null }>> {
  return partiesRepo.listActivePartyNames(client, companyId);
}

/** T-1505: active supplier and both-type parties (id, names, GSTIN) for matching a receipt's vendor. Read-only. */
export async function listSuppliersForMatching(client: PoolClient, companyId: string): Promise<partiesRepo.SupplierMatchRow[]> {
  return partiesRepo.listActiveSuppliersForMatching(client, companyId);
}

// ------------------------------------------------------------ bank_accounts

const BANK_ACCOUNT_SORT: Record<string, string> = { name: 'name', createdAt: 'created_at' };

export async function listBankAccounts(client: PoolClient, companyId: string, query: ListBankAccountsQuery): Promise<Paginated<BankAccountResponse>> {
  const { column, dir } = parseSort(query.sort, BANK_ACCOUNT_SORT, 'name');
  const { rows, total } = await bankAccountsRepo.listBankAccounts(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    sortColumn: column as 'name' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getBankAccount(client: PoolClient, companyId: string, id: string): Promise<BankAccountResponse> {
  const row = await bankAccountsRepo.findBankAccountById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
  return row;
}

export async function createBankAccount(client: PoolClient, companyId: string, body: CreateBankAccountBody, actor: Actor): Promise<BankAccountResponse> {
  const group = await requireSystemGroup(client, companyId, 'bank_accounts');

  const ledger = await uniqueGuarded(
    () =>
      ledgersRepo.insertLedger(client, {
        companyId,
        name: body.name,
        code: null,
        groupId: group.id,
        openingBalance: '0',
        openingDrCr: 'dr',
        isSystem: false,
      }),
    'MASTERS_BANK_ACCOUNT_LEDGER_NAME_TAKEN',
    ['name'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', ledger.id, { name: ledger.name, autoCreatedFor: 'bank_account' });

  const bankAccount = await uniqueGuarded(
    () =>
      bankAccountsRepo.insertBankAccount(client, {
        companyId,
        name: body.name,
        bankName: body.bankName ?? null,
        accountNumber: body.accountNumber,
        ifsc: body.ifsc,
        branch: body.branch ?? null,
        ledgerId: ledger.id,
      }),
    'MASTERS_BANK_ACCOUNT_TAKEN',
    ['accountNumber', 'ifsc'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'bank_account', bankAccount.id, { name: bankAccount.name });
  return bankAccount;
}

export async function updateBankAccount(client: PoolClient, companyId: string, id: string, body: UpdateBankAccountBody, actor: Actor): Promise<BankAccountResponse> {
  const existing = await bankAccountsRepo.findBankAccountById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
  const updated = await uniqueGuarded(
    () =>
      bankAccountsRepo.updateBankAccount(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.bankName !== undefined ? { bankName: body.bankName } : {}),
        ...(body.accountNumber !== undefined ? { accountNumber: body.accountNumber } : {}),
        ...(body.ifsc !== undefined ? { ifsc: body.ifsc } : {}),
        ...(body.branch !== undefined ? { branch: body.branch } : {}),
      }),
    'MASTERS_BANK_ACCOUNT_TAKEN',
    ['accountNumber', 'ifsc'],
  );
  if (!updated) throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'bank_account', updated.id, { patch: body });
  return updated;
}

export async function setBankAccountStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<BankAccountResponse> {
  const existing = await bankAccountsRepo.findBankAccountById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');

  if (status === 'active' && existing.ledgerId) {
    const ledger = await ledgersRepo.findLedgerById(client, companyId, existing.ledgerId);
    if (ledger && ledger.status !== 'active') throw new AppError('MASTERS_BANK_ACCOUNT_CONTROL_LEDGER_INACTIVE');
  }

  const updated = await bankAccountsRepo.updateBankAccountStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'bank_account', updated.id, { status });
  return updated;
}

// ----------------------------------------------------------------- tax_rates

const TAX_RATE_SORT: Record<string, string> = { name: 'name', rate: 'rate' };

export async function listTaxRates(client: PoolClient, companyId: string, query: ListTaxRatesQuery): Promise<Paginated<TaxRateResponse>> {
  const { column, dir } = parseSort(query.sort, TAX_RATE_SORT, 'name');
  const { rows, total } = await taxRatesRepo.listTaxRates(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    sortColumn: column as 'name' | 'rate',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getTaxRate(client: PoolClient, companyId: string, id: string): Promise<TaxRateResponse> {
  const row = await taxRatesRepo.findTaxRateById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  return row;
}

export async function createTaxRate(client: PoolClient, companyId: string, body: CreateTaxRateBody, actor: Actor): Promise<TaxRateResponse> {
  const created = await uniqueGuarded(
    () => taxRatesRepo.insertTaxRate(client, { companyId, name: body.name, rate: body.rate, cessRate: body.cessRate ?? '0', isSystem: false }),
    'MASTERS_TAX_RATE_NAME_TAKEN',
    ['name'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'tax_rate', created.id, { name: created.name });
  return created;
}

/** T-1302: batched tax-rate read. Unknown ids are absent. */
export async function getTaxRatesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<TaxRateResponse[]> {
  return taxRatesRepo.findTaxRatesByIds(client, companyId, [...new Set(ids)]);
}

export async function updateTaxRate(client: PoolClient, companyId: string, id: string, body: UpdateTaxRateBody, actor: Actor): Promise<TaxRateResponse> {
  const existing = await taxRatesRepo.findTaxRateById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  const updated = await uniqueGuarded(
    () =>
      taxRatesRepo.updateTaxRate(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.rate !== undefined ? { rate: body.rate } : {}),
        ...(body.cessRate !== undefined ? { cessRate: body.cessRate } : {}),
      }),
    'MASTERS_TAX_RATE_NAME_TAKEN',
    ['name'],
  );
  if (!updated) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'tax_rate', updated.id, { patch: body });
  return updated;
}

export async function setTaxRateStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<TaxRateResponse> {
  const existing = await taxRatesRepo.findTaxRateById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');

  if (status === 'inactive') {
    // Sequential — see the comment on the same pattern in `updateLedgerGroup`.
    const byItem = await taxRatesRepo.isReferencedByActiveItem(client, companyId, id);
    const byHsnCode = await taxRatesRepo.isReferencedByActiveHsnCode(client, companyId, id);
    if (byItem || byHsnCode) {
      throw new AppError('MASTERS_TAX_RATE_IN_USE');
    }
  }

  const updated = await taxRatesRepo.updateTaxRateStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'tax_rate', updated.id, { status });
  return updated;
}

// ----------------------------------------------------------------- hsn_codes

const HSN_CODE_SORT: Record<string, string> = { code: 'code', createdAt: 'created_at' };

/** `code` is 4/6/8 digits for `hsn`, exactly 6 digits for `sac` (T-0301). */
function assertHsnCodeShape(kind: string, code: string): void {
  if (kind === 'sac') {
    if (code.length !== 6) {
      throw new AppError('MASTERS_SAC_LENGTH_INVALID', undefined, { fieldIssues: { code: [{ code: 'SAC_LENGTH_INVALID' }] } });
    }
  } else if (![4, 6, 8].includes(code.length)) {
    throw new AppError('MASTERS_HSN_LENGTH_INVALID', undefined, { fieldIssues: { code: [{ code: 'HSN_LENGTH_INVALID' }] } });
  }
}

export async function listHsnCodes(client: PoolClient, companyId: string, query: ListHsnCodesQuery): Promise<Paginated<HsnCodeResponse>> {
  const { column, dir } = parseSort(query.sort, HSN_CODE_SORT, 'code');
  const { rows, total } = await hsnCodesRepo.listHsnCodes(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.kind !== undefined ? { kind: query.kind } : {}),
    sortColumn: column as 'code' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getHsnCode(client: PoolClient, companyId: string, id: string): Promise<HsnCodeResponse> {
  const row = await hsnCodesRepo.findHsnCodeById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
  return row;
}

export async function createHsnCode(client: PoolClient, companyId: string, body: CreateHsnCodeBody, actor: Actor): Promise<HsnCodeResponse> {
  assertHsnCodeShape(body.kind, body.code);
  if (body.defaultTaxRateId) {
    const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.defaultTaxRateId);
    if (!rate) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  }
  const created = await uniqueGuarded(
    () => hsnCodesRepo.insertHsnCode(client, { companyId, code: body.code, kind: body.kind, description: body.description, defaultTaxRateId: body.defaultTaxRateId ?? null }),
    'MASTERS_HSN_CODE_TAKEN',
    ['code'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'hsn_code', created.id, { code: created.code });
  return created;
}

export async function updateHsnCode(client: PoolClient, companyId: string, id: string, body: UpdateHsnCodeBody, actor: Actor): Promise<HsnCodeResponse> {
  const existing = await hsnCodesRepo.findHsnCodeById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');

  const effectiveKind = body.kind ?? existing.kind;
  const effectiveCode = body.code ?? existing.code;
  if (body.kind !== undefined || body.code !== undefined) {
    assertHsnCodeShape(effectiveKind, effectiveCode);
  }
  if (body.defaultTaxRateId) {
    const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.defaultTaxRateId);
    if (!rate) throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
  }

  const updated = await uniqueGuarded(
    () =>
      hsnCodesRepo.updateHsnCode(client, companyId, id, {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.kind !== undefined ? { kind: body.kind } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.defaultTaxRateId !== undefined ? { defaultTaxRateId: body.defaultTaxRateId } : {}),
      }),
    'MASTERS_HSN_CODE_TAKEN',
    ['code'],
  );
  if (!updated) throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'hsn_code', updated.id, { patch: body });
  return updated;
}

export async function setHsnCodeStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<HsnCodeResponse> {
  const existing = await hsnCodesRepo.findHsnCodeById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');

  if (status === 'active' && existing.defaultTaxRateId) {
    const rate = await taxRatesRepo.findTaxRateById(client, companyId, existing.defaultTaxRateId);
    if (rate && rate.status !== 'active') throw new AppError('MASTERS_HSN_TAX_RATE_INACTIVE');
  }

  const updated = await hsnCodesRepo.updateHsnCodeStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'hsn_code', updated.id, { status });
  return updated;
}

// ---------------------------------------------------------- expense_categories

const EXPENSE_CATEGORY_SORT: Record<string, string> = { name: 'name', createdAt: 'created_at' };

export async function listExpenseCategories(client: PoolClient, companyId: string, query: ListExpenseCategoriesQuery): Promise<Paginated<ExpenseCategoryResponse>> {
  const { column, dir } = parseSort(query.sort, EXPENSE_CATEGORY_SORT, 'name');
  const { rows, total } = await expenseCategoriesRepo.listExpenseCategories(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    sortColumn: column as 'name' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getExpenseCategory(client: PoolClient, companyId: string, id: string): Promise<ExpenseCategoryResponse> {
  const row = await expenseCategoriesRepo.findExpenseCategoryById(client, companyId, id);
  if (!row) throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
  return row;
}

export async function createExpenseCategory(client: PoolClient, companyId: string, body: CreateExpenseCategoryBody, actor: Actor): Promise<ExpenseCategoryResponse> {
  let ledgerId: string;
  if (body.ledgerId) {
    const ledger = await ledgersRepo.findLedgerById(client, companyId, body.ledgerId);
    if (!ledger) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    ledgerId = ledger.id;
  } else {
    const group = await requireSystemGroup(client, companyId, 'indirect_expenses');
    const ledger = await uniqueGuarded(
      () =>
        ledgersRepo.insertLedger(client, {
          companyId,
          name: body.name,
          code: null,
          groupId: group.id,
          openingBalance: '0',
          openingDrCr: 'dr',
          isSystem: false,
        }),
      'MASTERS_EXPENSE_CATEGORY_LEDGER_NAME_TAKEN',
      ['name'],
    );
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', ledger.id, { name: ledger.name, autoCreatedFor: 'expense_category' });
    ledgerId = ledger.id;
  }

  const created = await uniqueGuarded(
    () => expenseCategoriesRepo.insertExpenseCategory(client, { companyId, name: body.name, ledgerId, isSystem: false }),
    'MASTERS_EXPENSE_CATEGORY_NAME_TAKEN',
    ['name'],
  );
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'expense_category', created.id, { name: created.name });
  return created;
}

export async function updateExpenseCategory(client: PoolClient, companyId: string, id: string, body: UpdateExpenseCategoryBody, actor: Actor): Promise<ExpenseCategoryResponse> {
  const existing = await expenseCategoriesRepo.findExpenseCategoryById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');

  if (body.ledgerId) {
    const ledger = await ledgersRepo.findLedgerById(client, companyId, body.ledgerId);
    if (!ledger) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
  }

  const updated = await uniqueGuarded(
    () =>
      expenseCategoriesRepo.updateExpenseCategory(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.ledgerId !== undefined ? { ledgerId: body.ledgerId } : {}),
      }),
    'MASTERS_EXPENSE_CATEGORY_NAME_TAKEN',
    ['name'],
  );
  if (!updated) throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'expense_category', updated.id, { patch: body });
  return updated;
}

export async function setExpenseCategoryStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<ExpenseCategoryResponse> {
  const existing = await expenseCategoriesRepo.findExpenseCategoryById(client, companyId, id);
  if (!existing) throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');

  if (status === 'active' && existing.ledgerId) {
    const ledger = await ledgersRepo.findLedgerById(client, companyId, existing.ledgerId);
    if (ledger && ledger.status !== 'active') throw new AppError('MASTERS_EXPENSE_CATEGORY_LEDGER_INACTIVE');
  }

  const updated = await expenseCategoriesRepo.updateExpenseCategoryStatus(client, companyId, id, status);
  if (!updated) throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'expense_category', updated.id, { status });
  return updated;
}

// ---------------------------------------------------------------- cost_centres (M21)

const COST_CENTRE_SORT: Record<string, string> = { name: 'name', code: 'code', createdAt: 'created_at' };

export async function listCostCentres(client: PoolClient, companyId: string, query: ListCostCentresQuery): Promise<Paginated<CostCentreResponse>> {
  const { column, dir } = parseSort(query.sort, COST_CENTRE_SORT, 'name');
  const { rows, total } = await costCentresRepo.listCostCentres(client, {
    companyId,
    status: query.status,
    search: query.search ?? null,
    page: query.page,
    pageSize: query.pageSize,
    sortColumn: column as 'name' | 'code' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getCostCentre(client: PoolClient, companyId: string, id: string): Promise<CostCentreResponse> {
  const [row] = await costCentresRepo.findCostCentresByIds(client, companyId, [id]);
  if (!row) throw new AppError('MASTERS_COST_CENTRE_NOT_FOUND');
  return row;
}

const costCentreGuarded = <T>(run: () => Promise<T>): Promise<T> => uniqueGuarded(run, 'MASTERS_COST_CENTRE_NAME_TAKEN', ['name']);

export async function createCostCentre(client: PoolClient, companyId: string, body: CreateCostCentreBody, actor: Actor): Promise<CostCentreResponse> {
  const created = await costCentreGuarded(() => costCentresRepo.insertCostCentre(client, companyId, body.name, body.code ?? null));
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'cost_centre', created.id, { name: created.name });
  return created;
}

export async function updateCostCentre(client: PoolClient, companyId: string, id: string, body: UpdateCostCentreBody, actor: Actor): Promise<CostCentreResponse> {
  const current = await getCostCentre(client, companyId, id);
  const updated = await costCentreGuarded(() =>
    costCentresRepo.updateCostCentre(client, companyId, id, {
      name: body.name ?? current.name,
      code: body.code === undefined ? current.code : body.code,
      status: current.status,
    }),
  );
  if (!updated) throw new AppError('MASTERS_COST_CENTRE_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'cost_centre', id, { patch: body });
  return updated;
}

/** An inactive cost centre keeps its history and its budgets; it can no longer be put on a new entry. */
export async function setCostCentreStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<CostCentreResponse> {
  const { name, code } = await getCostCentre(client, companyId, id);
  const updated = await costCentresRepo.updateCostCentre(client, companyId, id, { name, code, status });
  if (!updated) throw new AppError('MASTERS_COST_CENTRE_NOT_FOUND');
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'cost_centre', id, { status });
  return updated;
}

/** By id, any status, for modules that tag or report by cost centre. Read-only. */
export async function getCostCentresByIds(client: PoolClient, companyId: string, ids: string[]): Promise<costCentresRepo.CostCentreRow[]> {
  return costCentresRepo.findCostCentresByIds(client, companyId, ids);
}

// ---------------------------------------------------------------- item_groups (T-6601)

const ITEM_GROUP_SORT: Record<string, string> = { name: 'name', createdAt: 'created_at' };

export async function listItemGroups(client: PoolClient, companyId: string, query: ListItemGroupsQuery): Promise<Paginated<ItemGroupResponse>> {
  const { column, dir } = parseSort(query.sort, ITEM_GROUP_SORT, 'name');
  const { rows, total } = await itemGroupsRepo.listItemGroups(client, {
    companyId,
    kind: query.kind ?? null,
    status: query.status,
    search: query.search ?? null,
    page: query.page,
    pageSize: query.pageSize,
    sortColumn: column as 'name' | 'created_at',
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

export async function getItemGroup(client: PoolClient, companyId: string, id: string): Promise<ItemGroupResponse> {
  const [row] = await itemGroupsRepo.findItemGroupsByIds(client, companyId, [id]);
  if (!row) throw new AppError('MASTERS_ITEM_GROUP_NOT_FOUND');
  return row;
}

export async function getItemGroupNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  return new Map((await itemGroupsRepo.findItemGroupsByIds(client, companyId, ids)).map((g) => [g.id, g.name]));
}

const itemGroupGuarded = <T>(run: () => Promise<T>): Promise<T> => uniqueGuarded(run, 'MASTERS_ITEM_GROUP_NAME_TAKEN', ['name']);

export async function createItemGroup(client: PoolClient, companyId: string, body: CreateItemGroupBody, actor: Actor): Promise<ItemGroupResponse> {
  const created = await itemGroupGuarded(() => itemGroupsRepo.insertItemGroup(client, companyId, body.kind, body.name));
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'item_group', created.id, { name: created.name, kind: created.kind });
  return created;
}

async function saveItemGroup(client: PoolClient, companyId: string, id: string, patch: { name?: string | undefined; status?: MasterStatusValue }): Promise<ItemGroupResponse> {
  const current = await getItemGroup(client, companyId, id);
  const updated = await itemGroupGuarded(() =>
    itemGroupsRepo.updateItemGroup(client, companyId, id, { name: patch.name ?? current.name, status: patch.status ?? current.status }),
  );
  if (!updated) throw new AppError('MASTERS_ITEM_GROUP_NOT_FOUND');
  return updated;
}

export async function updateItemGroup(client: PoolClient, companyId: string, id: string, body: UpdateItemGroupBody, actor: Actor): Promise<ItemGroupResponse> {
  const updated = await saveItemGroup(client, companyId, id, body);
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'item_group', id, { patch: body });
  return updated;
}

/** An inactive group stays on its items and in reports; it is no longer offered for an item. */
export async function setItemGroupStatus(client: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<ItemGroupResponse> {
  const updated = await saveItemGroup(client, companyId, id, { status });
  await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'item_group', id, { status });
  return updated;
}

// ----------------------------------------------------- default provisioning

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
export async function provisionCompanyDefaults(client: PoolClient, companyId: string, actor: Actor = {}): Promise<ProvisionCounts> {
  const groupIdByName = new Map<string, string>();

  // Primary groups first (parentName === null), then sub-groups — the seed
  // array is already ordered that way (masters-defaults.ts).
  for (const seed of LEDGER_GROUP_DEFAULTS) {
    const parentId = seed.parentName ? (groupIdByName.get(seed.parentName) ?? null) : null;
    const row = await ledgerGroupsRepo.upsertSystemLedgerGroup(client, companyId, seed.name, seed.nature, parentId, seed.systemKey);
    groupIdByName.set(seed.name, row.id);
  }

  const ledgerIdByName = new Map<string, string>();
  for (const seed of BASE_LEDGER_DEFAULTS) {
    const groupId = groupIdByName.get(seed.groupName);
    if (!groupId) throw new Error(`provisionCompanyDefaults: seed group "${seed.groupName}" was not provisioned.`);
    const row = await ledgersRepo.upsertSystemLedger(client, companyId, seed.name, groupId);
    ledgerIdByName.set(seed.name, row.id);
  }

  const indirectExpensesId = groupIdByName.get('Indirect Expenses');
  if (!indirectExpensesId) throw new Error('provisionCompanyDefaults: "Indirect Expenses" group was not provisioned.');
  for (const categoryName of EXPENSE_CATEGORY_DEFAULTS) {
    const ledgerRow = await ledgersRepo.upsertSystemLedger(client, companyId, categoryName, indirectExpensesId);
    await provisioningRepo.upsertSystemExpenseCategory(client, companyId, categoryName, ledgerRow.id);
  }

  for (const seed of TAX_RATE_DEFAULTS) {
    await provisioningRepo.upsertSystemTaxRate(client, companyId, seed.name, seed.rate);
  }

  const counts: ProvisionCounts = {
    ledgerGroups: LEDGER_GROUP_DEFAULTS.length,
    ledgers: BASE_LEDGER_DEFAULTS.length + EXPENSE_CATEGORY_DEFAULTS.length,
    taxRates: TAX_RATE_DEFAULTS.length,
    expenseCategories: EXPENSE_CATEGORY_DEFAULTS.length,
  };

  // ONE row, not sixty (T-0301 — "Provisioning writes one row").
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.MASTER_DEFAULTS_PROVISIONED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'company',
      entityId: companyId,
      summary: { ...counts },
    },
    actor,
  );

  return counts;
}

// ------------------------------------------------ posting API for `statement` (T-0803)

export type PartyPostingTarget = partiesRepo.PartyPostingTargetRow;
export type BankAccountPostingTarget = bankAccountsRepo.BankAccountPostingTargetRow;

export type PartyByLedger = partiesRepo.PartyByLedgerRow;

/** T-4202 D6: the party that owns each control ledger (inverse of `getPartyPostingTargets`). Ledgers that belong to no party are simply missing. Read-only. */
export async function getPartiesByLedgerIds(client: PoolClient, companyId: string, ledgerIds: string[]): Promise<PartyByLedger[]> {
  return partiesRepo.findByLedgerIds(client, companyId, ledgerIds);
}

/** T-4203: the parties that have a control ledger (all, or one), with that ledger. Read-only. */
export async function listPartiesWithLedgers(client: PoolClient, companyId: string, partyId?: string): Promise<PartyByLedger[]> {
  return partiesRepo.listWithLedgers(client, companyId, partyId);
}

/** T-4901: name, PAN, ledger and active flag of each party, for the tds module. Read-only; absent ids are simply missing. */
export type PartyTaxIdentity = partiesRepo.PartyTaxIdentityRow;

export async function getPartyTaxIdentities(client: PoolClient, companyId: string, partyIds: string[]): Promise<PartyTaxIdentity[]> {
  return partiesRepo.listTaxIdentities(client, companyId, partyIds);
}

/** The control ledger of each party, for a module that posts against a party. Read-only; absent ids are simply missing. */
export async function getPartyPostingTargets(client: PoolClient, companyId: string, partyIds: string[]): Promise<PartyPostingTarget[]> {
  return partiesRepo.findPostingTargets(client, companyId, partyIds);
}

/** The ledger of each bank account, for a module that posts against a bank. Read-only. */
export async function getBankAccountPostingTargets(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<BankAccountPostingTarget[]> {
  return bankAccountsRepo.findPostingTargets(client, companyId, bankAccountIds);
}

// ------------------------------------------------ posting API for `accounting`

/**
 * The public read the accounting module uses instead of reaching into the
 * ledger repository (HANDOFF §3.1, §9.12). Returns only the ledgers that
 * exist in this company; the caller reports the missing ones.
 */
export type PostingLedger = ledgersRepo.PostingLedgerRow;

export async function getPostingLedgers(client: PoolClient, companyId: string, ledgerIds: string[]): Promise<PostingLedger[]> {
  return ledgersRepo.findPostingLedgers(client, companyId, ledgerIds);
}

/** T-1503: active cash and bank ledgers (cash first, then banks by name), for a module that pays from them. Read-only. */
export type CashBankLedger = ledgersRepo.CashBankLedgerRow;

export async function listCashBankLedgers(client: PoolClient, companyId: string): Promise<CashBankLedger[]> {
  return ledgersRepo.listCashBankLedgers(client, companyId);
}

/** T-1503: expense categories by id (any status); ids that do not exist in this company are simply missing. Read-only. */
export async function getExpenseCategoriesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<expenseCategoriesRepo.ExpenseCategoryRow[]> {
  return expenseCategoriesRepo.findExpenseCategoriesByIds(client, companyId, ids);
}

/** T-1503: every active expense category of the company, by name, capped. Read-only. */
export async function listActiveExpenseCategories(client: PoolClient, companyId: string, cap = 500): Promise<expenseCategoriesRepo.ExpenseCategoryRow[]> {
  return expenseCategoriesRepo.listActiveExpenseCategories(client, companyId, cap);
}

/** `system_key -> group id` for this company (T-0801 D11). */
export async function listSystemGroupIds(client: PoolClient, companyId: string): Promise<Record<string, string>> {
  return ledgerGroupsRepo.listSystemGroupIds(client, companyId);
}

// ------------------------------------------------- T-0802: read model for the books

/** Public to the accounting module: ledgers joined to their group, with openings. Read-only. */
export type ReportLedger = ledgersRepo.ReportLedgerRow;
export type ReportGroup = ledgerGroupsRepo.ReportGroupRow;

export async function listReportLedgers(client: PoolClient, companyId: string, ids?: string[]): Promise<ReportLedger[]> {
  return ledgersRepo.listReportLedgers(client, companyId, ids);
}

export async function listReportGroups(client: PoolClient, companyId: string): Promise<ReportGroup[]> {
  return ledgerGroupsRepo.listReportGroups(client, companyId);
}

/** M15: every item (active and inactive) by name, so an import can match the ones that exist. Read-only. */
export async function listAllItems(client: PoolClient, companyId: string): Promise<ItemRecord[]> {
  return itemsRepo.listAllItems(client, companyId);
}

/** M15: every active tax rate. Read-only. */
export async function listActiveTaxRates(client: PoolClient, companyId: string): Promise<Array<{ id: string; rate: string; cessRate: string }>> {
  return taxRatesRepo.listActiveRates(client, companyId);
}

export type ReportParty = partiesRepo.ReportPartyRow;

/** T-1710: parties (active and inactive: an old balance outlives deactivation) for the outstanding reports and the statement/reminder tickets. Read-only. */
export async function listPartiesForReports(
  client: PoolClient,
  companyId: string,
  filter: { ids?: string[] | undefined; types?: Array<'customer' | 'supplier' | 'both'> | undefined } = {},
): Promise<ReportParty[]> {
  return partiesRepo.listForReports(client, companyId, filter);
}

/** T-7102: legal name, city and PIN of parties, by id. Read-only. */
export type PartyAddress = partiesRepo.PartyAddressRow;
export async function listPartyAddresses(client: PoolClient, companyId: string, partyIds: string[]): Promise<PartyAddress[]> {
  return partiesRepo.listAddresses(client, companyId, partyIds);
}
