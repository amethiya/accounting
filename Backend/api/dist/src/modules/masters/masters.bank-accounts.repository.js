function mapRow(row) {
    return {
        id: row.id,
        status: row.status,
        isSystem: row.is_system,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        name: row.name,
        bankName: row.bank_name,
        accountNumber: row.account_number,
        ifsc: row.ifsc,
        branch: row.branch,
        ledgerId: row.ledger_id,
    };
}
const COLUMNS = `id, status, is_system, created_at, updated_at, name, bank_name, account_number, ifsc, branch, ledger_id`;
export async function listBankAccounts(client, filter) {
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
        const p = params.length;
        conditions.push(`(name ILIKE $${p} OR bank_name ILIKE $${p} OR account_number ILIKE $${p})`);
    }
    const where = `WHERE ${conditions.join(' AND ')}`;
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM bank_accounts ${where}`, params);
    const rowsResult = await client.query(`SELECT ${COLUMNS} FROM bank_accounts ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findBankAccountById(client, companyId, id) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM bank_accounts WHERE id = $1 AND company_id = $2`, [
        id,
        companyId,
    ]);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function insertBankAccount(client, input) {
    const { rows } = await client.query(`INSERT INTO bank_accounts (company_id, name, bank_name, account_number, ifsc, branch, ledger_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNS}`, [input.companyId, input.name, input.bankName, input.accountNumber, input.ifsc, input.branch, input.ledgerId]);
    const row = rows[0];
    if (!row)
        throw new Error('insertBankAccount: INSERT ... RETURNING produced no row.');
    return mapRow(row);
}
export async function updateBankAccount(client, companyId, id, patch) {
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
    if (patch.bankName !== undefined)
        assign('bank_name', patch.bankName);
    if (patch.accountNumber !== undefined)
        assign('account_number', patch.accountNumber);
    if (patch.ifsc !== undefined)
        assign('ifsc', patch.ifsc);
    if (patch.branch !== undefined)
        assign('branch', patch.branch);
    if (sets.length === 0)
        return findBankAccountById(client, companyId, id);
    sets.push('updated_at = now()');
    values.push(id, companyId);
    const { rows } = await client.query(`UPDATE bank_accounts SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`, values);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function updateBankAccountStatus(client, companyId, id, status) {
    const { rows } = await client.query(`UPDATE bank_accounts SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`, [status, id, companyId]);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function findPostingTargets(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT b.id, b.status, b.ledger_id,
            COALESCE(l.status = 'active' AND g.status = 'active', false) AS ledger_active
       FROM bank_accounts b
       LEFT JOIN ledgers l ON l.id = b.ledger_id AND l.company_id = b.company_id
       LEFT JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
      WHERE b.company_id = $1 AND b.id = ANY($2::uuid[])`, [companyId, ids]);
    return rows.map((r) => ({ id: r.id, status: r.status, ledgerId: r.ledger_id, ledgerActive: r.ledger_active }));
}
//# sourceMappingURL=masters.bank-accounts.repository.js.map