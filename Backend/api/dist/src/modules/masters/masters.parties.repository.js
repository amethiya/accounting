function mapRow(row) {
    return {
        id: row.id,
        status: row.status,
        isSystem: row.is_system,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        name: row.name,
        partyType: row.party_type,
        legalName: row.legal_name,
        gstin: row.gstin,
        pan: row.pan,
        stateCode: row.state_code,
        phone: row.phone,
        email: row.email,
        addressLine1: row.address_line1,
        addressLine2: row.address_line2,
        city: row.city,
        pincode: row.pincode,
        openingBalance: row.opening_balance,
        openingDrCr: row.opening_dr_cr,
        creditDays: row.credit_days,
        creditLimit: row.credit_limit,
        ledgerId: row.ledger_id,
    };
}
// `p.*` plus the control ledger's opening balance/dr-cr, defaulted when
// `ledger_id` is null. Every column reference in WHERE/ORDER BY must be
// qualified — both `parties` and `ledgers` have `status`, `name` and
// `created_at` columns, so an unqualified reference is ambiguous once the
// join is present.
const COLUMNS = `p.id, p.status, p.is_system, p.created_at, p.updated_at, p.name, p.party_type, p.legal_name, p.gstin, p.pan,
  p.state_code, p.phone, p.email, p.address_line1, p.address_line2, p.city, p.pincode,
  COALESCE(l.opening_balance, 0) AS opening_balance, COALESCE(l.opening_dr_cr, 'dr') AS opening_dr_cr,
  p.credit_days, p.credit_limit, p.ledger_id`;
const FROM = `parties p LEFT JOIN ledgers l ON l.id = p.ledger_id`;
export async function listParties(client, filter) {
    const conditions = ['p.company_id = $1'];
    const params = [filter.companyId];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.status !== 'all')
        add('p.status = ?', filter.status);
    if (filter.search) {
        params.push(`%${filter.search}%`);
        const p = params.length;
        conditions.push(`(p.name ILIKE $${p} OR p.gstin ILIKE $${p} OR p.phone ILIKE $${p} OR p.email ILIKE $${p})`);
    }
    if (filter.type) {
        if (filter.type === 'both')
            add('p.party_type = ?', 'both');
        else {
            params.push(filter.type, 'both');
            conditions.push(`p.party_type IN ($${params.length - 1}, $${params.length})`);
        }
    }
    const where = `WHERE ${conditions.join(' AND ')}`;
    // No join needed for the count — every condition above is on `parties`
    // columns only, and the join can never drop or duplicate a party row
    // (`ledger_id` is unique when set).
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM parties p ${where}`, params);
    const rowsResult = await client.query(`SELECT ${COLUMNS} FROM ${FROM} ${where}
     ORDER BY p.${filter.sortColumn} ${filter.sortDir}, p.id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findPartyById(client, companyId, id) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE p.id = $1 AND p.company_id = $2`, [
        id,
        companyId,
    ]);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function insertParty(client, input) {
    const { rows } = await client.query(`INSERT INTO parties (company_id, name, party_type, legal_name, gstin, pan, state_code, phone, email,
       address_line1, address_line2, city, pincode, credit_days, credit_limit, ledger_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`, [
        input.companyId,
        input.name,
        input.partyType,
        input.legalName,
        input.gstin,
        input.pan,
        input.stateCode,
        input.phone,
        input.email,
        input.addressLine1,
        input.addressLine2,
        input.city,
        input.pincode,
        input.creditDays,
        input.creditLimit,
        input.ledgerId,
    ]);
    const row = rows[0];
    if (!row)
        throw new Error('insertParty: INSERT ... RETURNING produced no row.');
    // The insert has no ledger join to draw `openingBalance`/`openingDrCr`
    // from — re-read through the joined view so the returned PartyRow is
    // built the same way every other read of a party is.
    const full = await findPartyById(client, input.companyId, row.id);
    if (!full)
        throw new Error('insertParty: row vanished immediately after insert.');
    return full;
}
export async function updateParty(client, companyId, id, patch) {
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
    if (patch.partyType !== undefined)
        assign('party_type', patch.partyType);
    if (patch.legalName !== undefined)
        assign('legal_name', patch.legalName);
    if (patch.gstin !== undefined)
        assign('gstin', patch.gstin);
    if (patch.pan !== undefined)
        assign('pan', patch.pan);
    if (patch.stateCode !== undefined)
        assign('state_code', patch.stateCode);
    if (patch.phone !== undefined)
        assign('phone', patch.phone);
    if (patch.email !== undefined)
        assign('email', patch.email);
    if (patch.addressLine1 !== undefined)
        assign('address_line1', patch.addressLine1);
    if (patch.addressLine2 !== undefined)
        assign('address_line2', patch.addressLine2);
    if (patch.city !== undefined)
        assign('city', patch.city);
    if (patch.pincode !== undefined)
        assign('pincode', patch.pincode);
    if (patch.creditDays !== undefined)
        assign('credit_days', patch.creditDays);
    if (patch.creditLimit !== undefined)
        assign('credit_limit', patch.creditLimit);
    if (sets.length === 0)
        return findPartyById(client, companyId, id);
    sets.push('updated_at = now()');
    values.push(id, companyId);
    const { rows } = await client.query(`UPDATE parties SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING id`, values);
    const row = rows[0];
    if (!row)
        return null;
    return findPartyById(client, companyId, row.id);
}
export async function updatePartyStatus(client, companyId, id, status) {
    const { rows } = await client.query(`UPDATE parties SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING id`, [status, id, companyId]);
    const row = rows[0];
    if (!row)
        return null;
    return findPartyById(client, companyId, row.id);
}
/**
 * Active parties' names only, for the Statement Engine's exact-match
 * auto-link (T-0402). Read-only; deliberately no other columns.
 */
export async function listActivePartyNames(client, companyId) {
    const { rows } = await client.query(`SELECT id, name, legal_name FROM parties WHERE company_id = $1 AND status = 'active' ORDER BY id`, [companyId]);
    return rows.map((row) => ({ id: row.id, name: row.name, legalName: row.legal_name }));
}
/** T-1505: active supplier and both-type parties with the fields receipt vendor matching needs. Read-only. */
export async function listActiveSuppliersForMatching(client, companyId) {
    const { rows } = await client.query(`SELECT id, name, legal_name, gstin FROM parties
      WHERE company_id = $1 AND status = 'active' AND party_type IN ('supplier','both') ORDER BY id`, [companyId]);
    return rows.map((row) => ({ id: row.id, name: row.name, legalName: row.legal_name, gstin: row.gstin }));
}
export async function findPostingTargets(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT p.id, p.status, p.ledger_id,
            COALESCE(l.status = 'active' AND g.status = 'active', false) AS ledger_active
       FROM parties p
       LEFT JOIN ledgers l ON l.id = p.ledger_id AND l.company_id = p.company_id
       LEFT JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
      WHERE p.company_id = $1 AND p.id = ANY($2::uuid[])`, [companyId, ids]);
    return rows.map((r) => ({ id: r.id, status: r.status, ledgerId: r.ledger_id, ledgerActive: r.ledger_active }));
}
/** T-4203: every party that has a control ledger (optionally just one party), for the settle-on-account list. */
export async function listWithLedgers(client, companyId, partyId) {
    const { rows } = await client.query(`SELECT id, ledger_id, name, party_type::text AS type FROM parties
      WHERE company_id = $1 AND ledger_id IS NOT NULL AND ($2::uuid IS NULL OR id = $2::uuid)`, [companyId, partyId ?? null]);
    return rows.map((r) => ({ partyId: r.id, ledgerId: r.ledger_id, name: r.name, type: r.type }));
}
export async function findByLedgerIds(client, companyId, ledgerIds) {
    if (ledgerIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT id, ledger_id, name, party_type::text AS type FROM parties WHERE company_id = $1 AND ledger_id = ANY($2::uuid[])`, [companyId, ledgerIds]);
    return rows.map((r) => ({ partyId: r.id, ledgerId: r.ledger_id, name: r.name, type: r.type }));
}
export async function listForReports(client, companyId, filter) {
    const { rows } = await client.query(`SELECT id, name, gstin, party_type::text AS party_type, credit_days, email, phone, ledger_id FROM parties
      WHERE company_id = $1 AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[])) AND ($3::text[] IS NULL OR party_type::text = ANY($3::text[]))
      ORDER BY name, id`, [companyId, filter.ids ?? null, filter.types ?? null]);
    return rows.map((r) => ({ id: r.id, name: r.name, gstin: r.gstin, partyType: r.party_type, creditDays: r.credit_days, email: r.email, phone: r.phone, ledgerId: r.ledger_id }));
}
//# sourceMappingURL=masters.parties.repository.js.map