function mapRow(row) {
    return {
        id: row.id,
        status: row.status,
        isSystem: row.is_system,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        name: row.name,
        code: row.code,
        groupId: row.group_id,
        // NUMERIC comes back from node-pg as a string already — never parsed
        // through a JS number (HANDOFF §9.7).
        openingBalance: row.opening_balance,
        openingDrCr: row.opening_dr_cr,
        isNonCashExpense: row.is_non_cash_expense,
    };
}
const COLUMNS = `id, status, is_system, created_at, updated_at, name, code, group_id, opening_balance, opening_dr_cr, is_non_cash_expense`;
export async function listLedgers(client, filter) {
    const conditions = ['company_id = $1'];
    const params = [filter.companyId];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.status !== 'all')
        add('status = ?', filter.status);
    if (filter.search) {
        params.push(`%${filter.search}%`);
        conditions.push(`(name ILIKE $${params.length} OR code ILIKE $${params.length})`);
    }
    if (filter.groupId)
        add('group_id = ?', filter.groupId);
    const where = `WHERE ${conditions.join(' AND ')}`;
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM ledgers ${where}`, params);
    const rowsResult = await client.query(`SELECT ${COLUMNS} FROM ledgers ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findLedgerById(client, companyId, id) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ledgers WHERE id = $1 AND company_id = $2`, [
        id,
        companyId,
    ]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** Case-insensitive, matching the `(company_id, lower(name))` unique index. */
export async function findLedgerByName(client, companyId, name) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ledgers WHERE company_id = $1 AND lower(name) = lower($2)`, [companyId, name]);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function insertLedger(client, input) {
    const { rows } = await client.query(`INSERT INTO ledgers (company_id, name, code, group_id, opening_balance, opening_dr_cr, is_system, is_non_cash_expense)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${COLUMNS}`, [input.companyId, input.name, input.code, input.groupId, input.openingBalance, input.openingDrCr, input.isSystem, input.isNonCashExpense === true]);
    const row = rows[0];
    if (!row)
        throw new Error('insertLedger: INSERT ... RETURNING produced no row.');
    return mapRow(row);
}
export async function updateLedger(client, companyId, id, patch) {
    const sets = [];
    const values = [];
    let i = 1;
    const assign = (column, value) => {
        sets.push(`${column} = $${i}`);
        values.push(value);
        i += 1;
    };
    if (patch.name !== undefined)
        assign('name', patch.name);
    if (patch.code !== undefined)
        assign('code', patch.code);
    if (patch.groupId !== undefined)
        assign('group_id', patch.groupId);
    if (patch.openingBalance !== undefined)
        assign('opening_balance', patch.openingBalance);
    if (patch.openingDrCr !== undefined)
        assign('opening_dr_cr', patch.openingDrCr);
    if (patch.isNonCashExpense !== undefined)
        assign('is_non_cash_expense', patch.isNonCashExpense);
    if (sets.length === 0)
        return findLedgerById(client, companyId, id);
    sets.push('updated_at = now()');
    values.push(id, companyId);
    const { rows } = await client.query(`UPDATE ledgers SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`, values);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function updateLedgerStatus(client, companyId, id, status) {
    const { rows } = await client.query(`UPDATE ledgers SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`, [status, id, companyId]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** Whether this ledger is the control ledger of any row (any status) in the given table — used by the in-use checks. */
export async function isControlLedgerOf(client, companyId, ledgerId, table, activeOnly = false) {
    const statusClause = activeOnly ? `AND status = 'active'` : '';
    const { rows } = await client.query(`SELECT 1 FROM ${table} WHERE company_id = $1 AND ledger_id = $2 ${statusClause} LIMIT 1`, [companyId, ledgerId]);
    return rows.length > 0;
}
/**
 * Insert-if-absent (`ON CONFLICT ... DO NOTHING`), same pattern and same
 * reason as `upsertSystemLedgerGroup` — idempotent provisioning that never
 * reverts a user's case-only rename. The id is resolved with a follow-up
 * `SELECT` when the row already existed.
 */
export async function upsertSystemLedger(client, companyId, name, groupId) {
    const inserted = await client.query(`INSERT INTO ledgers (company_id, name, group_id, is_system)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (company_id, lower(name)) DO NOTHING
     RETURNING ${COLUMNS}`, [companyId, name, groupId]);
    if (inserted.rows[0])
        return mapRow(inserted.rows[0]);
    const existing = await client.query(`SELECT ${COLUMNS} FROM ledgers WHERE company_id = $1 AND lower(name) = lower($2)`, [companyId, name]);
    const row = existing.rows[0];
    if (!row)
        throw new Error('upsertSystemLedger: no row after DO NOTHING and no row found by name.');
    return mapRow(row);
}
/**
 * The cash/bank test walks the group's ancestors, so a sub-group of Bank
 * Accounts counts, and a renamed system group still counts because the match
 * is on `system_key` (T-0801 D10, D11). Depth is bounded by the masters chain
 * limit; the `depth` guard only protects against a corrupt cycle.
 */
export async function findPostingLedgers(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`WITH RECURSIVE chain AS (
       SELECT g.id AS start_id, g.id, g.parent_id, g.system_key, 0 AS depth
         FROM ledger_groups g
        WHERE g.company_id = $1 AND g.id IN (SELECT group_id FROM ledgers WHERE company_id = $1 AND id = ANY($2::uuid[]))
       UNION ALL
       SELECT c.start_id, p.id, p.parent_id, p.system_key, c.depth + 1
         FROM chain c JOIN ledger_groups p ON p.id = c.parent_id AND p.company_id = $1
        WHERE c.depth < 64
     ), cashbank AS (
       SELECT DISTINCT start_id FROM chain WHERE system_key IN ('cash_in_hand', 'bank_accounts', 'bank_od_cc')
     ), partygrp AS (
       SELECT DISTINCT start_id FROM chain WHERE system_key IN ('sundry_debtors', 'sundry_creditors')
     ), dutiesgrp AS (
       SELECT DISTINCT start_id FROM chain WHERE system_key = 'duties_taxes'
     )
     SELECT l.id, l.name, l.status, l.group_id, g.status AS group_status, g.nature,
            (l.group_id IN (SELECT start_id FROM cashbank)) AS is_cash_or_bank,
            (l.group_id IN (SELECT start_id FROM partygrp)
              OR EXISTS (SELECT 1 FROM parties p WHERE p.company_id = l.company_id AND p.ledger_id = l.id)) AS is_party_control,
            (l.group_id IN (SELECT start_id FROM dutiesgrp)) AS in_duties_taxes
       FROM ledgers l JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
      WHERE l.company_id = $1 AND l.id = ANY($2::uuid[])`, [companyId, ids]);
    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        status: row.status,
        groupId: row.group_id,
        groupStatus: row.group_status,
        nature: row.nature,
        isCashOrBank: row.is_cash_or_bank,
        isPartyControl: row.is_party_control,
        inDutiesTaxes: row.in_duties_taxes,
    }));
}
/** Every ledger of the company (or just `ids`), active or not: a deactivated ledger still has history. */
export async function listReportLedgers(client, companyId, ids) {
    const { rows } = await client.query(`SELECT l.id, l.name, l.status, l.group_id, g.name AS group_name, g.nature,
            l.opening_balance::text AS opening_balance, l.opening_dr_cr, l.is_non_cash_expense
       FROM ledgers l JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
      WHERE l.company_id = $1 AND ($2::uuid[] IS NULL OR l.id = ANY($2::uuid[]))`, [companyId, ids ?? null]);
    return rows.map((r) => ({
        id: r.id, name: r.name, status: r.status, groupId: r.group_id, groupName: r.group_name, nature: r.nature,
        openingBalance: r.opening_balance, openingDrCr: r.opening_dr_cr, isNonCashExpense: r.is_non_cash_expense,
    }));
}
/**
 * T-1503: the active cash and bank ledgers of the company (a ledger of an active group at or under Cash-in-Hand, Bank
 * Accounts or Bank OD/CC), cash first, then banks, each by name. Read-only.
 */
export async function listCashBankLedgers(client, companyId) {
    const { rows } = await client.query(`WITH RECURSIVE chain AS (
       SELECT g.id AS start_id, g.id, g.parent_id, g.system_key, 0 AS depth
         FROM ledger_groups g WHERE g.company_id = $1
       UNION ALL
       SELECT c.start_id, p.id, p.parent_id, p.system_key, c.depth + 1
         FROM chain c JOIN ledger_groups p ON p.id = c.parent_id AND p.company_id = $1
        WHERE c.depth < 64
     ), kinds AS (
       SELECT start_id,
              bool_or(system_key = 'cash_in_hand') AS is_cash,
              bool_or(system_key IN ('bank_accounts', 'bank_od_cc')) AS is_bank
         FROM chain GROUP BY start_id
     )
     SELECT l.id, l.name, k.is_cash
       FROM ledgers l
       JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
       JOIN kinds k ON k.start_id = l.group_id
      WHERE l.company_id = $1 AND l.status = 'active' AND g.status = 'active' AND (k.is_cash OR k.is_bank)
      ORDER BY k.is_cash DESC, lower(l.name), l.id`, [companyId]);
    return rows.map((r) => ({ id: r.id, name: r.name, kind: r.is_cash ? 'cash' : 'bank' }));
}
//# sourceMappingURL=masters.ledgers.repository.js.map