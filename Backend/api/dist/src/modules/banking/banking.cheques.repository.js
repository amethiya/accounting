/**
 * T-1606: reads and the one write of the cheque register. The register is a view over `banking_documents` rows with
 * `instrument = 'cheque'` (T-1601 D7); every statement is scoped by `company_id`. Business rules live in the service.
 */
/** SQL twin of `deriveChequeStatus` (banking.cheques.status.ts): same rules, so filter, counts and paging happen in the database. `$2` = today. */
const STATUS_SQL = `CASE
    WHEN h.status IN ('voided','discarded') THEN 'cancelled'
    WHEN h.status = 'bounced' THEN 'bounced'
    WHEN h.status = 'draft' THEN CASE WHEN h.cheque_date > $2::date THEN 'post_dated' ELSE 'due' END
    WHEN cm.match_id IS NOT NULL THEN 'cleared'
    WHEN h.presented_on IS NOT NULL THEN 'presented'
    ELSE 'pending' END`;
/** The live reconciliation match covering the document's voucher, if any. `$3` = the stale live matches (T-1607 D6), which never count as cleared. */
const CLEARED_JOIN = `LEFT JOIN LATERAL (
    SELECT e.match_id, m.cleared_on FROM bank_recon_match_entries e
      JOIN bank_recon_matches m ON m.company_id = e.company_id AND m.id = e.match_id
     WHERE e.company_id = h.company_id AND e.voucher_id = h.voucher_id AND e.live AND m.status = 'live' AND e.match_id <> ALL($3::uuid[])
       AND e.bank_account_id = (SELECT ba.id FROM bank_accounts ba WHERE ba.company_id = h.company_id AND ba.ledger_id = h.cash_bank_ledger_id) LIMIT 1) cm ON TRUE`;
const SELECT = `h.id::text AS id, h.doc_type::text AS "docType", h.number, h.status::text AS status, h.cash_bank_ledger_id::text AS "cashBankLedgerId",
  h.contra_to_ledger_id::text AS "contraToLedgerId", h.counterparty_kind::text AS "counterpartyKind", h.party_id::text AS "partyId",
  h.counterparty_ledger_id::text AS "counterpartyLedgerId", h.counterparty_name AS "counterpartyName", h.amount::text AS amount, h.date::text AS date,
  h.cheque_number AS "chequeNumber", h.cheque_date::text AS "chequeDate", h.cheque_bank AS "chequeBank", h.presented_on::text AS "presentedOn",
  h.bounced_on::text AS "bouncedOn", h.bounce_reason AS "bounceReason", h.bounce_charges::text AS "bounceCharges",
  h.bounce_voucher_id::text AS "bounceVoucherId", h.version, (${STATUS_SQL}) AS "registerStatus",
  cm.match_id::text AS "clearedMatchId", cm.cleared_on::text AS "clearedOn"`;
const SORT = { chequeDate: 'h.cheque_date', amount: 'h.amount', number: 'h.cheque_number' };
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
function toRow(raw) {
    return { ...raw, version: Number(raw.version) };
}
/** The base filter (everything but `status`), shared by the page and the counts. */
function baseWhere(companyId, today, staleMatchIds, q) {
    const args = [companyId, today, staleMatchIds];
    // `$2::date IS NOT NULL` keeps today bound in every statement built from this filter, including the plain count.
    const where = [`h.company_id = $1`, `$2::date IS NOT NULL`, `h.instrument = 'cheque'`, `h.cheque_number IS NOT NULL`, `h.cheque_date IS NOT NULL`];
    const add = (sql, value) => {
        args.push(value);
        where.push(sql.replace('?', `$${args.length}`));
    };
    if (q.direction === 'received')
        where.push(`h.doc_type = 'receipt'`);
    if (q.direction === 'issued')
        where.push(`h.doc_type IN ('payment','contra')`);
    if (q.bankLedgerId)
        add(`h.cash_bank_ledger_id = ?::uuid`, q.bankLedgerId);
    if (q.partyId)
        add(`h.party_id = ?::uuid`, q.partyId);
    if (q.from)
        add(`h.cheque_date >= ?::date`, q.from);
    if (q.to)
        add(`h.cheque_date <= ?::date`, q.to);
    if (q.search) {
        args.push(`%${escapeLike(q.search.trim())}%`);
        const p = `$${args.length}`;
        where.push(`(h.cheque_number ILIKE ${p} OR h.counterparty_name ILIKE ${p} OR h.number ILIKE ${p})`);
    }
    return { where: where.join(' AND '), args };
}
export async function listCheques(client, companyId, today, staleMatchIds, q) {
    const base = baseWhere(companyId, today, staleMatchIds, q);
    const statuses = q.status ?? [];
    const args = [...base.args];
    let statusSql = '';
    if (statuses.length > 0) {
        args.push(statuses);
        statusSql = ` AND (${STATUS_SQL}) = ANY($${args.length}::text[])`;
    }
    const from = `FROM banking_documents h ${CLEARED_JOIN}`;
    const dir = q.order === 'asc' ? 'ASC' : 'DESC';
    const page = await client.query(`SELECT ${SELECT} ${from} WHERE ${base.where}${statusSql}
      ORDER BY ${SORT[q.sort]} ${dir} NULLS LAST, h.created_at DESC, h.id
      LIMIT ${Math.trunc(q.pageSize)} OFFSET ${Math.trunc((q.page - 1) * q.pageSize)}`, args);
    const total = await client.query(`SELECT count(*)::text AS n ${from} WHERE ${base.where}${statusSql}`, args);
    const grouped = await client.query(`SELECT (${STATUS_SQL}) AS s, count(*)::text AS n ${from} WHERE ${base.where} GROUP BY 1`, base.args);
    const counts = {};
    for (const r of grouped.rows)
        counts[r.s] = Number(r.n);
    return { rows: page.rows.map(toRow), total: Number(total.rows[0]?.n ?? '0'), counts };
}
/** One register row (a cheque document), or null. */
export async function findCheque(client, companyId, today, staleMatchIds, id) {
    const { rows } = await client.query(`SELECT ${SELECT} FROM banking_documents h ${CLEARED_JOIN}
      WHERE h.company_id = $1 AND h.id = $4::uuid AND h.instrument = 'cheque' AND h.cheque_number IS NOT NULL AND h.cheque_date IS NOT NULL`, [companyId, today, staleMatchIds, id]);
    return rows[0] ? toRow(rows[0]) : null;
}
/** Sets or clears `presented_on` and bumps the version. The caller holds the row lock. */
export async function setPresentedOn(client, companyId, id, presentedOn, userId) {
    await client.query(`UPDATE banking_documents SET presented_on = $3::date, version = version + 1, updated_by = $4, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, presentedOn, userId]);
}
//# sourceMappingURL=banking.cheques.repository.js.map