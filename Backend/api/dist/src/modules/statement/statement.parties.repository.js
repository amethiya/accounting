import { VISIBLE_TXNS } from './statement.txns.repository.js';
import { escapeLike } from '../../lib/sql.js';
/** Data access for `statement_parties` and `statement_party_aliases` (T-0402). Data access only. */
export async function listActiveRegisterParties(client, companyId) {
    const { rows } = await client.query(`SELECT id, name_key, party_id FROM statement_parties WHERE company_id = $1 AND status = 'active'`, [companyId]);
    return rows.map((row) => ({ id: row.id, nameKey: row.name_key, partyId: row.party_id }));
}
/** Aliases of ACTIVE parties only — a merged party's aliases live on its survivor (T-0403). */
export async function listActiveAliases(client, companyId) {
    const { rows } = await client.query(`SELECT a.alias_key, a.statement_party_id
       FROM statement_party_aliases a
       JOIN statement_parties p ON p.id = a.statement_party_id
      WHERE a.company_id = $1 AND p.company_id = $1 AND p.status = 'active'`, [companyId]);
    return rows.map((row) => ({ aliasKey: row.alias_key, statementPartyId: row.statement_party_id }));
}
export async function insertRegisterParty(client, input) {
    const { rows } = await client.query(`INSERT INTO statement_parties (company_id, name, name_key, party_id, link_source, origin)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`, [input.companyId, input.name, input.nameKey, input.partyId, input.partyId === null ? null : (input.linkSource ?? 'auto'), input.origin]);
    const row = rows[0];
    if (!row)
        throw new Error('insertRegisterParty: INSERT ... RETURNING produced no row.');
    return row.id;
}
export async function insertAlias(client, input) {
    await client.query(`INSERT INTO statement_party_aliases (company_id, statement_party_id, alias_key, sample_raw, origin)
     VALUES ($1, $2, $3, $4, $5)`, [input.companyId, input.statementPartyId, input.aliasKey, input.sampleRaw, input.origin]);
}
const PARTY_COLUMNS = 'id, name, name_key, party_id, ledger_id, link_source, origin, status, merged_into_id';
function mapParty(row) {
    return {
        id: row.id,
        name: row.name,
        nameKey: row.name_key,
        partyId: row.party_id,
        ledgerId: row.ledger_id,
        linkSource: row.link_source,
        origin: row.origin,
        status: row.status,
        mergedIntoId: row.merged_into_id,
    };
}
/** `lock` takes a row lock for the rest of the transaction (merge, rename, link). */
export async function findRegisterPartyById(client, companyId, id, lock = false) {
    const { rows } = await client.query(`SELECT ${PARTY_COLUMNS} FROM statement_parties WHERE id = $1 AND company_id = $2${lock ? ' FOR UPDATE' : ''}`, [id, companyId]);
    return rows[0] ? mapParty(rows[0]) : null;
}
/** The ACTIVE statement party linked to a Masters party, if any. */
export async function findActiveByMastersParty(client, companyId, mastersPartyId, excludeId) {
    const { rows } = await client.query(`SELECT ${PARTY_COLUMNS} FROM statement_parties
      WHERE company_id = $1 AND party_id = $2 AND status = 'active' AND ($3::uuid IS NULL OR id <> $3)`, [companyId, mastersPartyId, excludeId ?? null]);
    return rows[0] ? mapParty(rows[0]) : null;
}
/** An ACTIVE party (other than `excludeId`) whose key, or any alias key, equals `key`. */
export async function findKeyOwner(client, companyId, key, excludeId) {
    const { rows } = await client.query(`SELECT p.id, p.name FROM statement_parties p
      WHERE p.company_id = $1 AND p.status = 'active' AND ($3::uuid IS NULL OR p.id <> $3)
        AND (p.name_key = $2 OR EXISTS (
              SELECT 1 FROM statement_party_aliases a
               WHERE a.company_id = $1 AND a.statement_party_id = p.id AND a.alias_key = $2))
      LIMIT 1`, [companyId, key, excludeId ?? null]);
    return rows[0] ?? null;
}
export async function aliasKeyExists(client, companyId, aliasKey) {
    const { rows } = await client.query(`SELECT 1 FROM statement_party_aliases WHERE company_id = $1 AND alias_key = $2`, [
        companyId,
        aliasKey,
    ]);
    return rows.length > 0;
}
export async function listAliasSamples(client, companyId, statementPartyId, limit) {
    const { rows } = await client.query(`SELECT sample_raw FROM statement_party_aliases WHERE company_id = $1 AND statement_party_id = $2
      ORDER BY created_at ASC, id ASC LIMIT $3`, [companyId, statementPartyId, limit]);
    return rows.map((row) => row.sample_raw);
}
export async function updatePartyName(client, companyId, id, name, nameKey) {
    await client.query(`UPDATE statement_parties SET name = $3, name_key = $4, updated_at = now() WHERE id = $1 AND company_id = $2`, [
        id,
        companyId,
        name,
        nameKey,
    ]);
}
export async function setPartyLink(client, companyId, id, mastersPartyId, linkSource) {
    await client.query(`UPDATE statement_parties SET party_id = $3, link_source = $4, updated_at = now() WHERE id = $1 AND company_id = $2`, [id, companyId, mastersPartyId, linkSource]);
}
/** T-0804: settle (a ledger id) or unsettle (null). `link_source` stays NULL: it belongs to the Masters-party link (CHECK in migration 0007). */
export async function setPartyLedger(client, companyId, id, ledgerId) {
    await client.query(`UPDATE statement_parties SET ledger_id = $3, updated_at = now() WHERE id = $1 AND company_id = $2`, [id, companyId, ledgerId]);
}
export async function repointAliases(client, companyId, fromId, toId) {
    const result = await client.query(`UPDATE statement_party_aliases SET statement_party_id = $3, origin = 'merge', updated_at = now()
      WHERE company_id = $1 AND statement_party_id = $2`, [companyId, fromId, toId]);
    return result.rowCount ?? 0;
}
export async function markPartyMerged(client, companyId, id, intoId) {
    await client.query(`UPDATE statement_parties
        SET status = 'merged', merged_into_id = $3, party_id = NULL, ledger_id = NULL, link_source = NULL, updated_at = now()
      WHERE id = $1 AND company_id = $2`, [id, companyId, intoId]);
}
/**
 * Counts and totals come from two single-pass GROUP BY aggregates over the
 * VISIBLE txns (parsed uploads only), joined to the parties — no N+1. The
 * linked Masters name/type is a read-only display join (a label, not a
 * masters rule), like the bank-account and user labels on uploads.
 */
const PARTY_AGGREGATES = `
  un AS (
    SELECT t.detected_party_id AS pid, COUNT(*)::int AS c,
           bool_or(t.side = 'purchase') AS has_p, bool_or(t.side = 'sales') AS has_s
      FROM ${VISIBLE_TXNS}
     WHERE t.company_id = $1 AND t.assigned_party_id IS NULL AND t.duplicate_of_txn_id IS NULL
       AND t.detected_party_id IS NOT NULL
     GROUP BY t.detected_party_id),
  asg AS (
    SELECT t.assigned_party_id AS pid, COUNT(*)::int AS c,
           COALESCE(SUM(COALESCE(t.debit, t.credit)) FILTER (WHERE t.side = 'purchase'), 0)::numeric(38,2) AS purchase_total,
           COALESCE(SUM(COALESCE(t.debit, t.credit)) FILTER (WHERE t.side = 'sales'), 0)::numeric(38,2) AS sales_total,
           bool_or(t.side = 'purchase') AS has_p, bool_or(t.side = 'sales') AS has_s
      FROM ${VISIBLE_TXNS}
     WHERE t.company_id = $1 AND t.assigned_party_id IS NOT NULL
     GROUP BY t.assigned_party_id)`;
const PARTY_SELECT = `SELECT p.id, p.name, p.name_key, p.party_id, p.ledger_id, p.link_source, p.origin, p.status, p.merged_into_id,
  p.created_at, p.updated_at, mp.name AS linked_name, mp.party_type AS linked_type,
  lg.name AS linked_ledger_name, lgg.name AS linked_ledger_group_name,
  COALESCE(un.c, 0) AS unassigned_count, COALESCE(asg.c, 0) AS assigned_count,
  COALESCE(asg.purchase_total, 0)::numeric(38,2)::text AS purchase_total,
  COALESCE(asg.sales_total, 0)::numeric(38,2)::text AS sales_total,
  (COALESCE(un.has_p, false) OR COALESCE(asg.has_p, false)) AS has_purchase,
  (COALESCE(un.has_s, false) OR COALESCE(asg.has_s, false)) AS has_sales
  FROM statement_parties p
  LEFT JOIN parties mp ON mp.id = p.party_id AND mp.company_id = p.company_id
  LEFT JOIN ledgers lg ON lg.id = p.ledger_id AND lg.company_id = p.company_id
  LEFT JOIN ledger_groups lgg ON lgg.id = lg.group_id AND lgg.company_id = lg.company_id
  LEFT JOIN un ON un.pid = p.id
  LEFT JOIN asg ON asg.pid = p.id`;
function mapListRow(row) {
    return {
        ...mapParty(row),
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        linkedName: row.linked_name,
        linkedType: row.linked_type,
        linkedLedgerName: row.linked_ledger_name,
        linkedLedgerGroupName: row.linked_ledger_group_name,
        unassignedCount: row.unassigned_count,
        assignedCount: row.assigned_count,
        purchaseTotal: row.purchase_total,
        salesTotal: row.sales_total,
        hasPurchase: row.has_purchase,
        hasSales: row.has_sales,
    };
}
export async function findPartyWithCounts(client, companyId, id) {
    const { rows } = await client.query(`WITH ${PARTY_AGGREGATES} ${PARTY_SELECT} WHERE p.company_id = $1 AND p.id = $2`, [companyId, id]);
    return rows[0] ? mapListRow(rows[0]) : null;
}
export async function listPartiesWithCounts(client, filter) {
    const conditions = ['p.company_id = $1'];
    const params = [filter.companyId];
    if (filter.status !== 'all') {
        params.push(filter.status);
        conditions.push(`p.status = $${params.length}`);
    }
    if (filter.search) {
        params.push(`%${escapeLike(filter.search)}%`);
        const n = params.length;
        conditions.push(`(p.name ILIKE $${n} OR EXISTS (SELECT 1 FROM statement_party_aliases a WHERE a.company_id = p.company_id AND a.statement_party_id = p.id AND a.sample_raw ILIKE $${n}))`);
    }
    if (filter.hasUnassigned !== undefined)
        conditions.push(filter.hasUnassigned ? 'COALESCE(un.c, 0) > 0' : 'COALESCE(un.c, 0) = 0');
    if (filter.hasAssigned !== undefined)
        conditions.push(filter.hasAssigned ? 'COALESCE(asg.c, 0) > 0' : 'COALESCE(asg.c, 0) = 0');
    if (filter.linked !== undefined)
        conditions.push(filter.linked ? '(p.party_id IS NOT NULL OR p.ledger_id IS NOT NULL)' : '(p.party_id IS NULL AND p.ledger_id IS NULL)');
    const where = `WHERE ${conditions.join(' AND ')}`;
    const totalResult = await client.query(`WITH ${PARTY_AGGREGATES} SELECT COUNT(*)::int AS count FROM statement_parties p LEFT JOIN un ON un.pid = p.id LEFT JOIN asg ON asg.pid = p.id ${where}`, params);
    // `sortColumn`/`sortDir` are whitelisted by the service before they get here.
    const sortExpression = filter.sortColumn === 'name' ? 'lower(p.name)' : filter.sortColumn;
    const { rows } = await client.query(`WITH ${PARTY_AGGREGATES} ${PARTY_SELECT} ${where}
      ORDER BY ${sortExpression} ${filter.sortDir}, p.id ASC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rows.map(mapListRow), total: totalResult.rows[0]?.count ?? 0 };
}
//# sourceMappingURL=statement.parties.repository.js.map