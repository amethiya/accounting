function mapRow(row) {
    return {
        id: row.id,
        status: row.status,
        isSystem: row.is_system,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        name: row.name,
        parentId: row.parent_id,
        nature: row.nature,
    };
}
const COLUMNS = `id, status, is_system, created_at, updated_at, name, parent_id, nature`;
export async function listLedgerGroups(client, filter) {
    const conditions = ['company_id = $1'];
    const params = [filter.companyId];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.status !== 'all')
        add('status = ?', filter.status);
    if (filter.search)
        add('name ILIKE ?', `%${filter.search}%`);
    if (filter.parentId)
        add('parent_id = ?', filter.parentId);
    if (filter.nature)
        add('nature = ?', filter.nature);
    const where = `WHERE ${conditions.join(' AND ')}`;
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM ledger_groups ${where}`, params);
    const rowsResult = await client.query(`SELECT ${COLUMNS} FROM ledger_groups ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findLedgerGroupById(client, companyId, id) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ledger_groups WHERE id = $1 AND company_id = $2`, [id, companyId]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** Case-insensitive lookup by name — used to resolve the seeded system groups (e.g. "Sundry Debtors") that control-ledger auto-creation targets. */
export async function findLedgerGroupByName(client, companyId, name) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ledger_groups WHERE company_id = $1 AND lower(name) = lower($2)`, [companyId, name]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** T-0801 D11: system groups are found by their stable key, never by name (a user may rename them). */
export async function findLedgerGroupBySystemKey(client, companyId, systemKey) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ledger_groups WHERE company_id = $1 AND system_key = $2`, [companyId, systemKey]);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function listSystemGroupIds(client, companyId) {
    const { rows } = await client.query(`SELECT id, system_key FROM ledger_groups WHERE company_id = $1 AND system_key IS NOT NULL`, [companyId]);
    return Object.fromEntries(rows.map((row) => [row.system_key, row.id]));
}
export async function insertLedgerGroup(client, input) {
    const { rows } = await client.query(`INSERT INTO ledger_groups (company_id, name, nature, parent_id, is_system)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNS}`, [input.companyId, input.name, input.nature, input.parentId, input.isSystem]);
    const row = rows[0];
    if (!row)
        throw new Error('insertLedgerGroup: INSERT ... RETURNING produced no row.');
    return mapRow(row);
}
export async function updateLedgerGroup(client, companyId, id, patch) {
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
    if (patch.nature !== undefined)
        assign('nature', patch.nature);
    if (patch.parentId !== undefined)
        assign('parent_id', patch.parentId);
    if (sets.length === 0)
        return findLedgerGroupById(client, companyId, id);
    sets.push('updated_at = now()');
    values.push(id, companyId);
    const { rows } = await client.query(`UPDATE ledger_groups SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`, values);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function updateLedgerGroupStatus(client, companyId, id, status) {
    const { rows } = await client.query(`UPDATE ledger_groups SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`, [status, id, companyId]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** Ancestor chain by id, root first — used by the service's cycle check (capped at 32 hops there). */
export async function findAncestorChain(client, companyId, startParentId) {
    const chain = [];
    let currentId = startParentId;
    let hops = 0;
    while (currentId && hops < 33) {
        const row = await findLedgerGroupById(client, companyId, currentId);
        if (!row)
            break;
        chain.push(row);
        currentId = row.parentId;
        hops += 1;
    }
    return chain;
}
/** Whether the group has any child groups (any status) — used by the in-use / immutability checks. */
export async function hasChildGroups(client, companyId, id, activeOnly = false) {
    const statusClause = activeOnly ? `AND status = 'active'` : '';
    const { rows } = await client.query(`SELECT 1 FROM ledger_groups WHERE company_id = $1 AND parent_id = $2 ${statusClause} LIMIT 1`, [companyId, id]);
    return rows.length > 0;
}
/** Whether the group has any ledgers under it (any status) — used by the in-use / immutability checks. */
export async function hasLedgers(client, companyId, groupId, activeOnly = false) {
    const statusClause = activeOnly ? `AND status = 'active'` : '';
    const { rows } = await client.query(`SELECT 1 FROM ledgers WHERE company_id = $1 AND group_id = $2 ${statusClause} LIMIT 1`, [companyId, groupId]);
    return rows.length > 0;
}
/**
 * Insert-if-absent (`ON CONFLICT ... DO NOTHING`) so provisioning is
 * idempotent WITHOUT reverting a user's case-only rename of a system row —
 * `DO UPDATE SET name = EXCLUDED.name` silently overwrote a rename on every
 * re-provisioning run, with no audit trail (T-0301 review finding). When the
 * row already exists the `INSERT ... RETURNING` produces nothing, so the id
 * is resolved with a follow-up `SELECT` on the same `(company_id,
 * lower(name))` unique index.
 */
export async function upsertSystemLedgerGroup(client, companyId, name, nature, parentId, systemKey) {
    // A group already holding this key (possibly renamed by the user) wins:
    // provisioning twice must neither duplicate it nor revert the rename.
    const byKey = await findLedgerGroupBySystemKey(client, companyId, systemKey);
    if (byKey)
        return byKey;
    const inserted = await client.query(`INSERT INTO ledger_groups (company_id, name, nature, parent_id, is_system, system_key)
     VALUES ($1, $2, $3, $4, true, $5)
     ON CONFLICT (company_id, lower(name)) DO NOTHING
     RETURNING ${COLUMNS}`, [companyId, name, nature, parentId, systemKey]);
    if (inserted.rows[0])
        return mapRow(inserted.rows[0]);
    const existing = await client.query(`UPDATE ledger_groups SET system_key = $3
      WHERE company_id = $1 AND lower(name) = lower($2) AND system_key IS NULL
      RETURNING ${COLUMNS}`, [companyId, name, systemKey]);
    if (existing.rows[0])
        return mapRow(existing.rows[0]);
    const row = (await client.query(`SELECT ${COLUMNS} FROM ledger_groups WHERE company_id = $1 AND lower(name) = lower($2)`, [companyId, name])).rows[0];
    if (!row)
        throw new Error('upsertSystemLedgerGroup: no row after DO NOTHING and no row found by name.');
    return mapRow(row);
}
export async function listReportGroups(client, companyId) {
    const { rows } = await client.query(`SELECT id, name, parent_id, nature FROM ledger_groups WHERE company_id = $1`, [companyId]);
    return rows.map((r) => ({ id: r.id, name: r.name, parentId: r.parent_id, nature: r.nature }));
}
//# sourceMappingURL=masters.ledger-groups.repository.js.map