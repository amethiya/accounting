import { Decimal } from 'decimal.js';
import * as bankAccountsRepo from './masters.bank-accounts.repository.js';
import * as expenseCategoriesRepo from './masters.expense-categories.repository.js';
import * as hsnCodesRepo from './masters.hsn-codes.repository.js';
import * as itemsRepo from './masters.items.repository.js';
import * as ledgerGroupsRepo from './masters.ledger-groups.repository.js';
import * as ledgersRepo from './masters.ledgers.repository.js';
import * as partiesRepo from './masters.parties.repository.js';
import * as provisioningRepo from './masters.provisioning.repository.js';
import * as taxRatesRepo from './masters.tax-rates.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { BASE_LEDGER_DEFAULTS, EXPENSE_CATEGORY_DEFAULTS, LEDGER_GROUP_DEFAULTS, TAX_RATE_DEFAULTS, } from '../../db/seeds/masters-defaults.js';
import { recordOn } from '../audit/audit.service.js';
// ------------------------------------------------------------------ helpers
function toPaginated(rows, total, page, pageSize) {
    return { data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
/**
 * Validates `sort` (`field:asc|desc`, already regex-checked by the shared
 * `listQuery` schema) against a per-resource whitelist and maps the
 * camelCase field name to its snake_case column — the only string ever
 * interpolated into an `ORDER BY` clause, and only after this check passes
 * (T-0301 AC 10, same rule T-0209 AC 8 established).
 */
function parseSort(sort, allowed, defaultField) {
    if (!sort)
        return { column: allowed[defaultField], dir: 'asc' };
    const [field, dir] = sort.split(':');
    const column = field ? allowed[field] : undefined;
    if (!column || (dir !== 'asc' && dir !== 'desc')) {
        throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: sort, allowed: Object.keys(allowed).join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
    }
    return { column, dir };
}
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
function throwIfPeriodLocked(err) {
    if (err && typeof err === 'object' && err.code === 'BKA02') {
        const detail = err.detail;
        throw new AppError('ACCOUNTING_PERIOD_LOCKED', { lockedThrough: detail ?? '' }, { cause: err });
    }
}
async function uniqueGuarded(fn, reason, fields) {
    try {
        return await fn();
    }
    catch (err) {
        throwIfPeriodLocked(err);
        if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
            const constraint = err.constraint;
            const fieldNames = Array.isArray(fields) ? fields : fields && constraint ? fields[constraint] : undefined;
            // `fieldIssues` is keyed by field NAME with a list of issues per field,
            // whereas `fieldNames` above is just the list of field names the
            // violated index covers: build the shape here, once, not at every call site.
            const fieldIssues = fieldNames
                ? Object.fromEntries(fieldNames.map((name) => [name, [{ code: 'ALREADY_EXISTS' }]]))
                : undefined;
            throw new AppError(reason, undefined, fieldIssues ? { fieldIssues, cause: err } : { cause: err });
        }
        throw err;
    }
}
async function auditMaster(client, companyId, actor, action, entityType, entityId, summary) {
    // Use `recordOn(client, ...)`, transaction-bound — every masters mutation
    // writes a row and audits it in the SAME request transaction. The other,
    // concrete `AuditWriter` implementation this module deliberately never
    // calls opens its own, separate connection, which cannot see this
    // transaction's uncommitted insert (the exact FK violation T-0210 fixed
    // in `createCompany`; see `audit/audit.service.ts`'s own doc comment for
    // the full reasoning).
    await recordOn(client, {
        action,
        scopeType: 'company',
        scopeId: companyId,
        companyId,
        entityType,
        entityId,
        ...(summary ? { summary } : {}),
    }, actor);
}
// ------------------------------------------------------------ ledger_groups
const LEDGER_GROUP_SORT = { name: 'name', nature: 'nature', createdAt: 'created_at' };
const MAX_GROUP_CHAIN_HOPS = 32;
/**
 * Resolves and validates a (prospective) parent: same-company existence
 * (RLS already hides a cross-company id, so a miss here is a genuine 404 —
 * T-0301), then walks the ancestor chain looking for `selfId` (a cycle) and
 * capping the walk at `MAX_GROUP_CHAIN_HOPS` (a chain that long is treated
 * as corrupt, not patiently walked forever). `selfId` is `null` on create —
 * a row that doesn't exist yet cannot be its own ancestor.
 */
async function resolveParentGroup(client, companyId, selfId, parentId) {
    if (selfId && parentId === selfId) {
        throw new AppError('MASTERS_LEDGER_GROUP_SELF_PARENT', undefined, { fieldIssues: { parentId: [{ code: 'SELF_REFERENCE' }] } });
    }
    const parent = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, parentId);
    if (!parent)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    let current = parent;
    let hops = 0;
    while (current) {
        if (selfId && current.id === selfId) {
            throw new AppError('MASTERS_LEDGER_GROUP_CYCLE', undefined, { fieldIssues: { parentId: [{ code: 'CYCLE' }] } });
        }
        if (!current.parentId)
            break;
        hops += 1;
        if (hops > MAX_GROUP_CHAIN_HOPS) {
            throw new AppError('MASTERS_LEDGER_GROUP_CHAIN_TOO_DEEP', { max: MAX_GROUP_CHAIN_HOPS }, { fieldIssues: { parentId: [{ code: 'CHAIN_TOO_DEEP', params: { max: MAX_GROUP_CHAIN_HOPS } }] } });
        }
        current = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, current.parentId);
    }
    return parent;
}
function assertNatureMatchesParent(nature, parent) {
    if (nature !== parent.nature) {
        throw new AppError('MASTERS_LEDGER_GROUP_NATURE_MISMATCH', { parentNature: parent.nature }, { fieldIssues: { nature: [{ code: 'NATURE_MUST_MATCH_PARENT', params: { parentNature: parent.nature } }] } });
    }
}
export async function listLedgerGroups(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, LEDGER_GROUP_SORT, 'name');
    const { rows, total } = await ledgerGroupsRepo.listLedgerGroups(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        ...(query.parentId !== undefined ? { parentId: query.parentId } : {}),
        ...(query.nature !== undefined ? { nature: query.nature } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getLedgerGroup(client, companyId, id) {
    const row = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    return row;
}
export async function createLedgerGroup(client, companyId, body, actor) {
    let parentId = null;
    if (body.parentId) {
        const parent = await resolveParentGroup(client, companyId, null, body.parentId);
        assertNatureMatchesParent(body.nature, parent);
        parentId = parent.id;
    }
    const created = await uniqueGuarded(() => ledgerGroupsRepo.insertLedgerGroup(client, { companyId, name: body.name, nature: body.nature, parentId, isSystem: false }), 'MASTERS_LEDGER_GROUP_NAME_TAKEN', ['name']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger_group', created.id, { name: created.name });
    return created;
}
export async function updateLedgerGroup(client, companyId, id, body, actor) {
    const existing = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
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
    let parentId;
    if (body.parentId !== undefined) {
        if (body.parentId === null) {
            parentId = null;
        }
        else {
            const parent = await resolveParentGroup(client, companyId, id, body.parentId);
            assertNatureMatchesParent(effectiveNature, parent);
            parentId = parent.id;
        }
    }
    else if (body.nature !== undefined && existing.parentId) {
        // Nature changed but parent didn't — the existing parent must still match.
        const parent = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.parentId);
        if (parent)
            assertNatureMatchesParent(effectiveNature, parent);
    }
    const updated = await uniqueGuarded(() => ledgerGroupsRepo.updateLedgerGroup(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.nature !== undefined ? { nature: body.nature } : {}),
        ...(parentId !== undefined ? { parentId } : {}),
    }), 'MASTERS_LEDGER_GROUP_NAME_TAKEN', ['name']);
    if (!updated)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'ledger_group', updated.id, { patch: body });
    return updated;
}
export async function setLedgerGroupStatus(client, companyId, id, status, actor) {
    const existing = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    if (status === 'inactive') {
        // Structural: a system ledger GROUP may never be deactivated (unlike the
        // other seven resources' system rows, which are freely deactivatable).
        if (existing.isSystem)
            throw new AppError('MASTERS_LEDGER_GROUP_SYSTEM_DEACTIVATE');
        // Sequential — see the comment on the same pattern in `updateLedgerGroup`.
        const hasChildren = await ledgerGroupsRepo.hasChildGroups(client, companyId, id, true);
        const hasOwnLedgers = await ledgerGroupsRepo.hasLedgers(client, companyId, id, true);
        if (hasChildren || hasOwnLedgers) {
            throw new AppError('MASTERS_LEDGER_GROUP_HAS_ACTIVE_CHILDREN');
        }
    }
    else if (existing.parentId) {
        const parent = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.parentId);
        if (parent && parent.status !== 'active') {
            throw new AppError('MASTERS_LEDGER_GROUP_PARENT_INACTIVE');
        }
    }
    const updated = await ledgerGroupsRepo.updateLedgerGroupStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'ledger_group', updated.id, { status });
    return updated;
}
// ------------------------------------------------------------------ ledgers
const LEDGER_SORT = { name: 'name', code: 'code', createdAt: 'created_at' };
/**
 * `ledgers` carries two unique indexes that a single insert/update can hit —
 * `ledgers_company_name_key` and the partial `ledgers_company_code_key`
 * (`0006_masters.sql`) — so `uniqueGuarded` needs the real constraint name
 * to pick which field(s) to report (T-0311/WP-A/D6).
 */
const LEDGER_UNIQUE_FIELDS = {
    ledgers_company_name_key: ['name'],
    ledgers_company_code_key: ['code'],
};
export async function listLedgers(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, LEDGER_SORT, 'name');
    const { rows, total } = await ledgersRepo.listLedgers(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        ...(query.groupId !== undefined ? { groupId: query.groupId } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
/** T-1301: a ledger by exact (case-insensitive) name, or null. Read-only; for modules that adopt a ledger they rely on. */
export async function findLedgerByName(client, companyId, name) {
    return ledgersRepo.findLedgerByName(client, companyId, name);
}
export async function getLedger(client, companyId, id) {
    const row = await ledgersRepo.findLedgerById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    return row;
}
/** T-1705: the non-cash flag is only meaningful on an expense ledger. */
function assertNonCashAllowed(groupNature) {
    if (groupNature !== 'expense') {
        throw new AppError('MASTERS_LEDGER_NON_CASH_NOT_EXPENSE', undefined, { fieldIssues: { isNonCashExpense: [{ code: 'NOT_ALLOWED' }] } });
    }
}
/**
 * `opts.isSystem` is for a module that provisions a ledger it relies on
 * (accounting's ledger defaults, T-1301 D7); the HTTP path never sets it.
 */
export async function createLedger(client, companyId, body, actor, opts = {}) {
    const group = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, body.groupId);
    if (!group)
        throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
    if (body.isNonCashExpense === true)
        assertNonCashAllowed(group.nature);
    const created = await uniqueGuarded(() => ledgersRepo.insertLedger(client, {
        companyId,
        name: body.name,
        code: body.code ?? null,
        groupId: group.id,
        openingBalance: body.openingBalance ?? '0',
        openingDrCr: body.openingDrCr ?? 'dr',
        isSystem: opts.isSystem === true,
        ...(body.isNonCashExpense === true ? { isNonCashExpense: true } : {}),
    }), 'MASTERS_LEDGER_NAME_OR_CODE_TAKEN', LEDGER_UNIQUE_FIELDS);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', created.id, {
        name: created.name,
        ...(created.isNonCashExpense ? { isNonCashExpense: true } : {}),
    });
    return created;
}
export async function updateLedger(client, companyId, id, body, actor) {
    const existing = await ledgersRepo.findLedgerById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    let groupId;
    if (body.groupId !== undefined && body.groupId !== existing.groupId) {
        const newGroup = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, body.groupId);
        if (!newGroup)
            throw new AppError('MASTERS_LEDGER_GROUP_NOT_FOUND');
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
        if (g)
            assertNonCashAllowed(g.nature);
    }
    const updated = await uniqueGuarded(() => ledgersRepo.updateLedger(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(groupId !== undefined ? { groupId } : {}),
        ...(body.openingBalance !== undefined ? { openingBalance: body.openingBalance } : {}),
        ...(body.openingDrCr !== undefined ? { openingDrCr: body.openingDrCr } : {}),
        ...(body.isNonCashExpense !== undefined ? { isNonCashExpense: body.isNonCashExpense } : {}),
    }), 'MASTERS_LEDGER_NAME_OR_CODE_TAKEN', LEDGER_UNIQUE_FIELDS);
    if (!updated)
        throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'ledger', updated.id, { patch: body });
    return updated;
}
export async function setLedgerStatus(client, companyId, id, status, actor) {
    const existing = await ledgersRepo.findLedgerById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    if (status === 'inactive') {
        // Sequential — see the comment on the same pattern in `updateLedgerGroup`.
        const isPartyLedger = await ledgersRepo.isControlLedgerOf(client, companyId, id, 'parties', true);
        const isBankLedger = await ledgersRepo.isControlLedgerOf(client, companyId, id, 'bank_accounts', true);
        const isExpenseLedger = await ledgersRepo.isControlLedgerOf(client, companyId, id, 'expense_categories', true);
        if (isPartyLedger || isBankLedger || isExpenseLedger) {
            throw new AppError('MASTERS_LEDGER_IS_CONTROL_LEDGER');
        }
    }
    else {
        const group = await ledgerGroupsRepo.findLedgerGroupById(client, companyId, existing.groupId);
        if (group && group.status !== 'active') {
            throw new AppError('MASTERS_LEDGER_GROUP_INACTIVE');
        }
    }
    const updated = await ledgersRepo.updateLedgerStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'ledger', updated.id, { status });
    return updated;
}
// ------------------------------------------------------------------ parties
const PARTY_SORT = { name: 'name', createdAt: 'created_at' };
/** GSTIN's first two characters must equal the state code — a structural property of a GSTIN, not a tax rule (T-0301). */
function assertGstinMatchesState(gstin, stateCode) {
    if (!gstin || !stateCode)
        return;
    if (gstin.slice(0, 2) !== stateCode) {
        throw new AppError('MASTERS_PARTY_GSTIN_STATE_MISMATCH', undefined, {
            fieldIssues: { gstin: [{ code: 'GSTIN_STATE_MISMATCH' }], stateCode: [{ code: 'GSTIN_STATE_MISMATCH' }] },
        });
    }
}
/**
 * Customer -> Sundry Debtors, supplier -> Sundry Creditors, "both" ->
 * Sundry Debtors (the receivable side; a "both" party still nets against
 * one control ledger and Debtors is the more common net position for a
 * counterparty a company both sells to and buys from — T-0301, not a PRD
 * rule, a service-level default).
 */
function controlGroupKeyForPartyType(partyType) {
    return partyType === 'supplier' ? 'sundry_creditors' : 'sundry_debtors';
}
/** T-0801 D11: found by the stable `system_key`, because a user may rename a system group. */
async function requireSystemGroup(client, companyId, key) {
    const group = await ledgerGroupsRepo.findLedgerGroupBySystemKey(client, companyId, key);
    if (!group) {
        throw new AppError('MASTERS_SYSTEM_GROUP_MISSING', { name: key });
    }
    return group;
}
const partyChangeGuards = [];
export function registerPartyChangeGuard(guard) {
    if (!partyChangeGuards.includes(guard))
        partyChangeGuards.push(guard);
}
async function runPartyChangeGuards(ctx, change) {
    for (const guard of partyChangeGuards)
        await guard(ctx, change);
}
export async function listParties(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, PARTY_SORT, 'name');
    const { rows, total } = await partiesRepo.listParties(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        ...(query.type !== undefined ? { type: query.type } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getParty(client, companyId, id) {
    const row = await partiesRepo.findPartyById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_PARTY_NOT_FOUND');
    return row;
}
export async function createParty(client, companyId, body, actor) {
    assertGstinMatchesState(body.gstin, body.stateCode);
    const group = await requireSystemGroup(client, companyId, controlGroupKeyForPartyType(body.partyType));
    const ledger = await uniqueGuarded(() => ledgersRepo.insertLedger(client, {
        companyId,
        name: body.name,
        code: null,
        groupId: group.id,
        openingBalance: body.openingBalance ?? '0',
        openingDrCr: body.openingDrCr ?? 'dr',
        isSystem: false,
    }), 'MASTERS_PARTY_LEDGER_NAME_TAKEN', ['name']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', ledger.id, { name: ledger.name, autoCreatedFor: 'party' });
    const party = await uniqueGuarded(() => partiesRepo.insertParty(client, {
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
    }), 'MASTERS_PARTY_NAME_TAKEN', ['name']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'party', party.id, { name: party.name });
    return party;
}
export async function updateParty(client, companyId, id, body, actor) {
    const existing = await partiesRepo.findPartyById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_PARTY_NOT_FOUND');
    const effectiveGstin = body.gstin !== undefined ? body.gstin : existing.gstin;
    const effectiveStateCode = body.stateCode !== undefined ? body.stateCode : existing.stateCode;
    assertGstinMatchesState(effectiveGstin, effectiveStateCode);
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
        }
        catch (err) {
            throwIfPeriodLocked(err);
            throw err;
        }
    }
    const updated = await uniqueGuarded(() => partiesRepo.updateParty(client, companyId, id, {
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
    }), 'MASTERS_PARTY_NAME_TAKEN', ['name']);
    if (!updated)
        throw new AppError('MASTERS_PARTY_NOT_FOUND');
    // One `masters.updated` audit row for the party entity — the ledger
    // write above is part of this same mutation, not a separate edit
    // (T-0301 addendum item 6). `body.patch` already carries the changed
    // opening balance/dr-cr when present.
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'party', updated.id, { patch: body });
    return updated;
}
export async function setPartyStatus(client, companyId, id, status, actor) {
    const existing = await partiesRepo.findPartyById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_PARTY_NOT_FOUND');
    if (status === 'active' && existing.ledgerId) {
        const ledger = await ledgersRepo.findLedgerById(client, companyId, existing.ledgerId);
        if (ledger && ledger.status !== 'active') {
            throw new AppError('MASTERS_PARTY_CONTROL_LEDGER_INACTIVE');
        }
    }
    const updated = await partiesRepo.updatePartyStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_PARTY_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'party', updated.id, { status });
    return updated;
}
// --------------------------------------------------------------------- items
const ITEM_SORT = { name: 'name', code: 'code', createdAt: 'created_at' };
/** Same two-index shape as `ledgers` — see `LEDGER_UNIQUE_FIELDS` (T-0311/WP-A/D6). */
const ITEM_UNIQUE_FIELDS = {
    items_company_name_key: ['name'],
    items_company_code_key: ['code'],
};
/** `hsnCode` required for `itemType = 'goods'`, rejected for `itemType = 'service'` (T-0301) — checked against the EFFECTIVE type/code so create and update agree. */
function assertItemHsnRule(itemType, hsnCode) {
    if (itemType === 'goods' && !hsnCode) {
        throw new AppError('MASTERS_ITEM_HSN_REQUIRED', undefined, { fieldIssues: { hsnCode: [{ code: 'HSN_REQUIRED_FOR_GOODS' }] } });
    }
    if (itemType === 'service' && hsnCode) {
        throw new AppError('MASTERS_ITEM_HSN_NOT_ALLOWED', undefined, { fieldIssues: { hsnCode: [{ code: 'HSN_NOT_ALLOWED_FOR_SERVICE' }] } });
    }
}
export async function listItems(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, ITEM_SORT, 'name');
    const { rows, total } = await itemsRepo.listItems(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        ...(query.itemType !== undefined ? { itemType: query.itemType } : {}),
        ...(query.taxRateId !== undefined ? { taxRateId: query.taxRateId } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getItem(client, companyId, id) {
    const row = await itemsRepo.findItemById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_ITEM_NOT_FOUND');
    return row;
}
/** T-1302: batched item read for a module that snapshots items onto its own lines. Unknown ids are absent. Server-internal: carries rates, never send as is. */
export async function getItemsByIds(client, companyId, ids) {
    return itemsRepo.findItemsByIds(client, companyId, [...new Set(ids)]);
}
export async function createItem(client, companyId, body, actor) {
    assertItemHsnRule(body.itemType, body.hsnCode);
    if (body.taxRateId) {
        const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.taxRateId);
        if (!rate)
            throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    }
    const created = await uniqueGuarded(() => itemsRepo.insertItem(client, {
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
    }), 'MASTERS_ITEM_NAME_OR_CODE_TAKEN', ITEM_UNIQUE_FIELDS);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'item', created.id, { name: created.name });
    return created;
}
/**
 * T-1201 D12: a module that holds records about an item (inventory) registers a
 * guard that may refuse a change to it. A registry, because masters -> inventory
 * -> masters would be a cycle. Guards run before the write, inside the caller's
 * transaction, and throw an `AppError` to refuse.
 */
function sameDecimal(a, b) {
    return new Decimal(a).equals(new Decimal(b));
}
const itemChangeGuards = [];
export function registerItemChangeGuard(guard) {
    if (!itemChangeGuards.includes(guard))
        itemChangeGuards.push(guard);
}
async function runItemChangeGuards(ctx, change) {
    for (const guard of itemChangeGuards)
        await guard(ctx, change);
}
/** T-1203: the whole goods catalogue for stock reports (name order); `search` matches name or code. */
export async function listGoodsForStock(client, companyId, search) {
    const rows = await itemsRepo.listGoodsItems(client, companyId, search ?? null);
    return rows.map(toStockItem);
}
export async function getStockItems(client, companyId, ids) {
    const rows = await itemsRepo.findItemsByIds(client, companyId, [...new Set(ids)]);
    return rows.map(toStockItem);
}
function toStockItem(r) {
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
    };
}
export async function updateItem(client, companyId, id, body, actor) {
    const existing = await itemsRepo.findItemById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_ITEM_NOT_FOUND');
    const effectiveItemType = body.itemType ?? existing.itemType;
    const effectiveHsnCode = body.hsnCode !== undefined ? body.hsnCode : existing.hsnCode;
    assertItemHsnRule(effectiveItemType, effectiveHsnCode);
    if (body.taxRateId) {
        const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.taxRateId);
        if (!rate)
            throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    }
    await runItemChangeGuards({ client, companyId, actor }, {
        existing,
        ...(body.itemType !== undefined && body.itemType !== existing.itemType ? { itemType: body.itemType } : {}),
        ...(body.openingStock !== undefined && !sameDecimal(body.openingStock, existing.openingStock) ? { openingStock: body.openingStock } : {}),
        ...(body.openingStockRate !== undefined && !sameDecimal(body.openingStockRate, existing.openingStockRate)
            ? { openingStockRate: body.openingStockRate }
            : {}),
    });
    const updated = await uniqueGuarded(() => itemsRepo.updateItem(client, companyId, id, {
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
    }), 'MASTERS_ITEM_NAME_OR_CODE_TAKEN', ITEM_UNIQUE_FIELDS);
    if (!updated)
        throw new AppError('MASTERS_ITEM_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'item', updated.id, { patch: body });
    return updated;
}
export async function setItemStatus(client, companyId, id, status, actor) {
    const existing = await itemsRepo.findItemById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_ITEM_NOT_FOUND');
    if (status === 'active' && existing.taxRateId) {
        const rate = await taxRatesRepo.findTaxRateById(client, companyId, existing.taxRateId);
        if (rate && rate.status !== 'active')
            throw new AppError('MASTERS_ITEM_TAX_RATE_INACTIVE');
    }
    if (status !== existing.status)
        await runItemChangeGuards({ client, companyId, actor }, { existing, status });
    const updated = await itemsRepo.updateItemStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_ITEM_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'item', updated.id, { status });
    return updated;
}
/**
 * T-0402 — read-only helper for the Statement Engine: the active parties'
 * names, so it can auto-link a detected counterparty to an EXACT normalised
 * match without importing this module's repository (HANDOFF §3.1, §9.12).
 */
export async function listPartyNamesForMatching(client, companyId) {
    return partiesRepo.listActivePartyNames(client, companyId);
}
/** T-1505: active supplier and both-type parties (id, names, GSTIN) for matching a receipt's vendor. Read-only. */
export async function listSuppliersForMatching(client, companyId) {
    return partiesRepo.listActiveSuppliersForMatching(client, companyId);
}
// ------------------------------------------------------------ bank_accounts
const BANK_ACCOUNT_SORT = { name: 'name', createdAt: 'created_at' };
export async function listBankAccounts(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, BANK_ACCOUNT_SORT, 'name');
    const { rows, total } = await bankAccountsRepo.listBankAccounts(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getBankAccount(client, companyId, id) {
    const row = await bankAccountsRepo.findBankAccountById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
    return row;
}
export async function createBankAccount(client, companyId, body, actor) {
    const group = await requireSystemGroup(client, companyId, 'bank_accounts');
    const ledger = await uniqueGuarded(() => ledgersRepo.insertLedger(client, {
        companyId,
        name: body.name,
        code: null,
        groupId: group.id,
        openingBalance: '0',
        openingDrCr: 'dr',
        isSystem: false,
    }), 'MASTERS_BANK_ACCOUNT_LEDGER_NAME_TAKEN', ['name']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', ledger.id, { name: ledger.name, autoCreatedFor: 'bank_account' });
    const bankAccount = await uniqueGuarded(() => bankAccountsRepo.insertBankAccount(client, {
        companyId,
        name: body.name,
        bankName: body.bankName ?? null,
        accountNumber: body.accountNumber,
        ifsc: body.ifsc,
        branch: body.branch ?? null,
        ledgerId: ledger.id,
    }), 'MASTERS_BANK_ACCOUNT_TAKEN', ['accountNumber', 'ifsc']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'bank_account', bankAccount.id, { name: bankAccount.name });
    return bankAccount;
}
export async function updateBankAccount(client, companyId, id, body, actor) {
    const existing = await bankAccountsRepo.findBankAccountById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
    const updated = await uniqueGuarded(() => bankAccountsRepo.updateBankAccount(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.bankName !== undefined ? { bankName: body.bankName } : {}),
        ...(body.accountNumber !== undefined ? { accountNumber: body.accountNumber } : {}),
        ...(body.ifsc !== undefined ? { ifsc: body.ifsc } : {}),
        ...(body.branch !== undefined ? { branch: body.branch } : {}),
    }), 'MASTERS_BANK_ACCOUNT_TAKEN', ['accountNumber', 'ifsc']);
    if (!updated)
        throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'bank_account', updated.id, { patch: body });
    return updated;
}
export async function setBankAccountStatus(client, companyId, id, status, actor) {
    const existing = await bankAccountsRepo.findBankAccountById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
    if (status === 'active' && existing.ledgerId) {
        const ledger = await ledgersRepo.findLedgerById(client, companyId, existing.ledgerId);
        if (ledger && ledger.status !== 'active')
            throw new AppError('MASTERS_BANK_ACCOUNT_CONTROL_LEDGER_INACTIVE');
    }
    const updated = await bankAccountsRepo.updateBankAccountStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_BANK_ACCOUNT_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'bank_account', updated.id, { status });
    return updated;
}
// ----------------------------------------------------------------- tax_rates
const TAX_RATE_SORT = { name: 'name', rate: 'rate' };
export async function listTaxRates(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, TAX_RATE_SORT, 'name');
    const { rows, total } = await taxRatesRepo.listTaxRates(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getTaxRate(client, companyId, id) {
    const row = await taxRatesRepo.findTaxRateById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    return row;
}
export async function createTaxRate(client, companyId, body, actor) {
    const created = await uniqueGuarded(() => taxRatesRepo.insertTaxRate(client, { companyId, name: body.name, rate: body.rate, cessRate: body.cessRate ?? '0', isSystem: false }), 'MASTERS_TAX_RATE_NAME_TAKEN', ['name']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'tax_rate', created.id, { name: created.name });
    return created;
}
/** T-1302: batched tax-rate read. Unknown ids are absent. */
export async function getTaxRatesByIds(client, companyId, ids) {
    return taxRatesRepo.findTaxRatesByIds(client, companyId, [...new Set(ids)]);
}
export async function updateTaxRate(client, companyId, id, body, actor) {
    const existing = await taxRatesRepo.findTaxRateById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    const updated = await uniqueGuarded(() => taxRatesRepo.updateTaxRate(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.rate !== undefined ? { rate: body.rate } : {}),
        ...(body.cessRate !== undefined ? { cessRate: body.cessRate } : {}),
    }), 'MASTERS_TAX_RATE_NAME_TAKEN', ['name']);
    if (!updated)
        throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'tax_rate', updated.id, { patch: body });
    return updated;
}
export async function setTaxRateStatus(client, companyId, id, status, actor) {
    const existing = await taxRatesRepo.findTaxRateById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    if (status === 'inactive') {
        // Sequential — see the comment on the same pattern in `updateLedgerGroup`.
        const byItem = await taxRatesRepo.isReferencedByActiveItem(client, companyId, id);
        const byHsnCode = await taxRatesRepo.isReferencedByActiveHsnCode(client, companyId, id);
        if (byItem || byHsnCode) {
            throw new AppError('MASTERS_TAX_RATE_IN_USE');
        }
    }
    const updated = await taxRatesRepo.updateTaxRateStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'tax_rate', updated.id, { status });
    return updated;
}
// ----------------------------------------------------------------- hsn_codes
const HSN_CODE_SORT = { code: 'code', createdAt: 'created_at' };
/** `code` is 4/6/8 digits for `hsn`, exactly 6 digits for `sac` (T-0301). */
function assertHsnCodeShape(kind, code) {
    if (kind === 'sac') {
        if (code.length !== 6) {
            throw new AppError('MASTERS_SAC_LENGTH_INVALID', undefined, { fieldIssues: { code: [{ code: 'SAC_LENGTH_INVALID' }] } });
        }
    }
    else if (![4, 6, 8].includes(code.length)) {
        throw new AppError('MASTERS_HSN_LENGTH_INVALID', undefined, { fieldIssues: { code: [{ code: 'HSN_LENGTH_INVALID' }] } });
    }
}
export async function listHsnCodes(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, HSN_CODE_SORT, 'code');
    const { rows, total } = await hsnCodesRepo.listHsnCodes(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        ...(query.kind !== undefined ? { kind: query.kind } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getHsnCode(client, companyId, id) {
    const row = await hsnCodesRepo.findHsnCodeById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
    return row;
}
export async function createHsnCode(client, companyId, body, actor) {
    assertHsnCodeShape(body.kind, body.code);
    if (body.defaultTaxRateId) {
        const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.defaultTaxRateId);
        if (!rate)
            throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    }
    const created = await uniqueGuarded(() => hsnCodesRepo.insertHsnCode(client, { companyId, code: body.code, kind: body.kind, description: body.description, defaultTaxRateId: body.defaultTaxRateId ?? null }), 'MASTERS_HSN_CODE_TAKEN', ['code']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'hsn_code', created.id, { code: created.code });
    return created;
}
export async function updateHsnCode(client, companyId, id, body, actor) {
    const existing = await hsnCodesRepo.findHsnCodeById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
    const effectiveKind = body.kind ?? existing.kind;
    const effectiveCode = body.code ?? existing.code;
    if (body.kind !== undefined || body.code !== undefined) {
        assertHsnCodeShape(effectiveKind, effectiveCode);
    }
    if (body.defaultTaxRateId) {
        const rate = await taxRatesRepo.findTaxRateById(client, companyId, body.defaultTaxRateId);
        if (!rate)
            throw new AppError('MASTERS_TAX_RATE_NOT_FOUND');
    }
    const updated = await uniqueGuarded(() => hsnCodesRepo.updateHsnCode(client, companyId, id, {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.kind !== undefined ? { kind: body.kind } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.defaultTaxRateId !== undefined ? { defaultTaxRateId: body.defaultTaxRateId } : {}),
    }), 'MASTERS_HSN_CODE_TAKEN', ['code']);
    if (!updated)
        throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'hsn_code', updated.id, { patch: body });
    return updated;
}
export async function setHsnCodeStatus(client, companyId, id, status, actor) {
    const existing = await hsnCodesRepo.findHsnCodeById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
    if (status === 'active' && existing.defaultTaxRateId) {
        const rate = await taxRatesRepo.findTaxRateById(client, companyId, existing.defaultTaxRateId);
        if (rate && rate.status !== 'active')
            throw new AppError('MASTERS_HSN_TAX_RATE_INACTIVE');
    }
    const updated = await hsnCodesRepo.updateHsnCodeStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_HSN_CODE_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'hsn_code', updated.id, { status });
    return updated;
}
// ---------------------------------------------------------- expense_categories
const EXPENSE_CATEGORY_SORT = { name: 'name', createdAt: 'created_at' };
export async function listExpenseCategories(client, companyId, query) {
    const { column, dir } = parseSort(query.sort, EXPENSE_CATEGORY_SORT, 'name');
    const { rows, total } = await expenseCategoriesRepo.listExpenseCategories(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        ...(query.search !== undefined ? { search: query.search } : {}),
        sortColumn: column,
        sortDir: dir,
    });
    return toPaginated(rows, total, query.page, query.pageSize);
}
export async function getExpenseCategory(client, companyId, id) {
    const row = await expenseCategoriesRepo.findExpenseCategoryById(client, companyId, id);
    if (!row)
        throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
    return row;
}
export async function createExpenseCategory(client, companyId, body, actor) {
    let ledgerId;
    if (body.ledgerId) {
        const ledger = await ledgersRepo.findLedgerById(client, companyId, body.ledgerId);
        if (!ledger)
            throw new AppError('MASTERS_LEDGER_NOT_FOUND');
        ledgerId = ledger.id;
    }
    else {
        const group = await requireSystemGroup(client, companyId, 'indirect_expenses');
        const ledger = await uniqueGuarded(() => ledgersRepo.insertLedger(client, {
            companyId,
            name: body.name,
            code: null,
            groupId: group.id,
            openingBalance: '0',
            openingDrCr: 'dr',
            isSystem: false,
        }), 'MASTERS_EXPENSE_CATEGORY_LEDGER_NAME_TAKEN', ['name']);
        await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'ledger', ledger.id, { name: ledger.name, autoCreatedFor: 'expense_category' });
        ledgerId = ledger.id;
    }
    const created = await uniqueGuarded(() => expenseCategoriesRepo.insertExpenseCategory(client, { companyId, name: body.name, ledgerId, isSystem: false }), 'MASTERS_EXPENSE_CATEGORY_NAME_TAKEN', ['name']);
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_CREATED, 'expense_category', created.id, { name: created.name });
    return created;
}
export async function updateExpenseCategory(client, companyId, id, body, actor) {
    const existing = await expenseCategoriesRepo.findExpenseCategoryById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
    if (body.ledgerId) {
        const ledger = await ledgersRepo.findLedgerById(client, companyId, body.ledgerId);
        if (!ledger)
            throw new AppError('MASTERS_LEDGER_NOT_FOUND');
    }
    const updated = await uniqueGuarded(() => expenseCategoriesRepo.updateExpenseCategory(client, companyId, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.ledgerId !== undefined ? { ledgerId: body.ledgerId } : {}),
    }), 'MASTERS_EXPENSE_CATEGORY_NAME_TAKEN', ['name']);
    if (!updated)
        throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_UPDATED, 'expense_category', updated.id, { patch: body });
    return updated;
}
export async function setExpenseCategoryStatus(client, companyId, id, status, actor) {
    const existing = await expenseCategoriesRepo.findExpenseCategoryById(client, companyId, id);
    if (!existing)
        throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
    if (status === 'active' && existing.ledgerId) {
        const ledger = await ledgersRepo.findLedgerById(client, companyId, existing.ledgerId);
        if (ledger && ledger.status !== 'active')
            throw new AppError('MASTERS_EXPENSE_CATEGORY_LEDGER_INACTIVE');
    }
    const updated = await expenseCategoriesRepo.updateExpenseCategoryStatus(client, companyId, id, status);
    if (!updated)
        throw new AppError('MASTERS_EXPENSE_CATEGORY_NOT_FOUND');
    await auditMaster(client, companyId, actor, AUDIT_ACTIONS.MASTER_STATUS_CHANGED, 'expense_category', updated.id, { status });
    return updated;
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
export async function provisionCompanyDefaults(client, companyId, actor = {}) {
    const groupIdByName = new Map();
    // Primary groups first (parentName === null), then sub-groups — the seed
    // array is already ordered that way (masters-defaults.ts).
    for (const seed of LEDGER_GROUP_DEFAULTS) {
        const parentId = seed.parentName ? (groupIdByName.get(seed.parentName) ?? null) : null;
        const row = await ledgerGroupsRepo.upsertSystemLedgerGroup(client, companyId, seed.name, seed.nature, parentId, seed.systemKey);
        groupIdByName.set(seed.name, row.id);
    }
    const ledgerIdByName = new Map();
    for (const seed of BASE_LEDGER_DEFAULTS) {
        const groupId = groupIdByName.get(seed.groupName);
        if (!groupId)
            throw new Error(`provisionCompanyDefaults: seed group "${seed.groupName}" was not provisioned.`);
        const row = await ledgersRepo.upsertSystemLedger(client, companyId, seed.name, groupId);
        ledgerIdByName.set(seed.name, row.id);
    }
    const indirectExpensesId = groupIdByName.get('Indirect Expenses');
    if (!indirectExpensesId)
        throw new Error('provisionCompanyDefaults: "Indirect Expenses" group was not provisioned.');
    for (const categoryName of EXPENSE_CATEGORY_DEFAULTS) {
        const ledgerRow = await ledgersRepo.upsertSystemLedger(client, companyId, categoryName, indirectExpensesId);
        await provisioningRepo.upsertSystemExpenseCategory(client, companyId, categoryName, ledgerRow.id);
    }
    for (const seed of TAX_RATE_DEFAULTS) {
        await provisioningRepo.upsertSystemTaxRate(client, companyId, seed.name, seed.rate);
    }
    const counts = {
        ledgerGroups: LEDGER_GROUP_DEFAULTS.length,
        ledgers: BASE_LEDGER_DEFAULTS.length + EXPENSE_CATEGORY_DEFAULTS.length,
        taxRates: TAX_RATE_DEFAULTS.length,
        expenseCategories: EXPENSE_CATEGORY_DEFAULTS.length,
    };
    // ONE row, not sixty (T-0301 — "Provisioning writes one row").
    await recordOn(client, {
        action: AUDIT_ACTIONS.MASTER_DEFAULTS_PROVISIONED,
        scopeType: 'company',
        scopeId: companyId,
        companyId,
        entityType: 'company',
        entityId: companyId,
        summary: { ...counts },
    }, actor);
    return counts;
}
/** T-4202 D6: the party that owns each control ledger (inverse of `getPartyPostingTargets`). Ledgers that belong to no party are simply missing. Read-only. */
export async function getPartiesByLedgerIds(client, companyId, ledgerIds) {
    return partiesRepo.findByLedgerIds(client, companyId, ledgerIds);
}
/** T-4203: the parties that have a control ledger (all, or one), with that ledger. Read-only. */
export async function listPartiesWithLedgers(client, companyId, partyId) {
    return partiesRepo.listWithLedgers(client, companyId, partyId);
}
/** The control ledger of each party, for a module that posts against a party. Read-only; absent ids are simply missing. */
export async function getPartyPostingTargets(client, companyId, partyIds) {
    return partiesRepo.findPostingTargets(client, companyId, partyIds);
}
/** The ledger of each bank account, for a module that posts against a bank. Read-only. */
export async function getBankAccountPostingTargets(client, companyId, bankAccountIds) {
    return bankAccountsRepo.findPostingTargets(client, companyId, bankAccountIds);
}
export async function getPostingLedgers(client, companyId, ledgerIds) {
    return ledgersRepo.findPostingLedgers(client, companyId, ledgerIds);
}
export async function listCashBankLedgers(client, companyId) {
    return ledgersRepo.listCashBankLedgers(client, companyId);
}
/** T-1503: expense categories by id (any status); ids that do not exist in this company are simply missing. Read-only. */
export async function getExpenseCategoriesByIds(client, companyId, ids) {
    return expenseCategoriesRepo.findExpenseCategoriesByIds(client, companyId, ids);
}
/** T-1503: every active expense category of the company, by name, capped. Read-only. */
export async function listActiveExpenseCategories(client, companyId, cap = 500) {
    return expenseCategoriesRepo.listActiveExpenseCategories(client, companyId, cap);
}
/** `system_key -> group id` for this company (T-0801 D11). */
export async function listSystemGroupIds(client, companyId) {
    return ledgerGroupsRepo.listSystemGroupIds(client, companyId);
}
export async function listReportLedgers(client, companyId, ids) {
    return ledgersRepo.listReportLedgers(client, companyId, ids);
}
export async function listReportGroups(client, companyId) {
    return ledgerGroupsRepo.listReportGroups(client, companyId);
}
/** T-1710: parties (active and inactive: an old balance outlives deactivation) for the outstanding reports and the statement/reminder tickets. Read-only. */
export async function listPartiesForReports(client, companyId, filter = {}) {
    return partiesRepo.listForReports(client, companyId, filter);
}
//# sourceMappingURL=masters.service.js.map