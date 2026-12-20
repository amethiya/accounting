/** camelCase field -> [snake_case column, how to read it]. Dates and numerics come back as text (no JS Date, no float). */
const COLS = {
    id: ['id', 'text'],
    docType: ['doc_type', 'text'],
    status: ['status', 'text'],
    origin: ['origin', 'text'],
    version: ['version', 'num'],
    number: ['number', 'text'],
    seriesKey: ['series_key', 'text'],
    seriesSeq: ['series_seq', 'num'],
    financialYearId: ['financial_year_id', 'text'],
    date: ['date', 'date'],
    cashBankLedgerId: ['cash_bank_ledger_id', 'text'],
    contraToLedgerId: ['contra_to_ledger_id', 'text'],
    counterpartyKind: ['counterparty_kind', 'text'],
    partyId: ['party_id', 'text'],
    counterpartyLedgerId: ['counterparty_ledger_id', 'text'],
    counterpartyName: ['counterparty_name', 'text'],
    amount: ['amount', 'num'],
    allocatedTotal: ['allocated_total', 'num'],
    onAccountAmount: ['on_account_amount', 'num'],
    instrument: ['instrument', 'text'],
    instrumentReference: ['instrument_reference', 'text'],
    chequeNumber: ['cheque_number', 'text'],
    chequeDate: ['cheque_date', 'date'],
    chequeBank: ['cheque_bank', 'text'],
    presentedOn: ['presented_on', 'date'],
    bouncedOn: ['bounced_on', 'date'],
    bounceReason: ['bounce_reason', 'text'],
    bounceCharges: ['bounce_charges', 'num'],
    bounceChargesLedgerId: ['bounce_charges_ledger_id', 'text'],
    bounceVoucherId: ['bounce_voucher_id', 'text'],
    reference: ['reference', 'text'],
    narration: ['narration', 'text'],
    statementTxnId: ['statement_txn_id', 'text'],
    voucherId: ['voucher_id', 'text'],
    postedBy: ['posted_by', 'text'],
    postedAt: ['posted_at', 'ts'],
    approvedBy: ['approved_by', 'text'],
    voidedAt: ['voided_at', 'ts'],
    voidReason: ['void_reason', 'text'],
    idempotencyKey: ['idempotency_key', 'text'],
    idempotencyHash: ['idempotency_hash', 'text'],
    createdBy: ['created_by', 'text'],
    createdAt: ['created_at', 'ts'],
};
const castOf = (kind, ref) => kind === 'text' ? ref : kind === 'ts' ? `to_char(${ref} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')` : `${ref}::text`;
const headerSelect = (alias) => Object.entries(COLS)
    .map(([field, [col, kind]]) => `${castOf(kind, `${alias}.${col}`)} AS "${field}"`)
    .join(', ');
function mapRow(raw) {
    const out = { ...raw };
    out.version = Number(raw.version);
    return out;
}
// ------------------------------------------------------------------ reads
/** The header; `lock` takes `FOR UPDATE` (the one row lock of every post, void and reallocation). */
export async function findHeader(client, companyId, id, lock = false) {
    const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM banking_documents h WHERE h.company_id = $1 AND h.id = $2${lock ? ' FOR UPDATE' : ''}`, [companyId, id]);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function findByIdempotencyKey(client, companyId, key) {
    const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM banking_documents h WHERE h.company_id = $1 AND h.idempotency_key = $2`, [companyId, key]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export async function lockIdempotencyKey(client, companyId, key) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`banking-idem:${companyId}:${key}`]);
}
export async function today(client) {
    const { rows } = await client.query(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
    return rows[0].d;
}
export async function listUserNames(client, ids) {
    const unique = [...new Set(ids)];
    if (unique.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
    return new Map(rows.map((r) => [r.id, r.full_name]));
}
const SORT_COL = { date: 'h.date', number: 'h.number', amount: 'h.amount' };
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
export async function listHeaders(client, companyId, f) {
    const args = [companyId, f.docType];
    const where = [`h.company_id = $1`, `h.doc_type = $2::banking_doc_type`];
    const add = (sql, value) => {
        args.push(value);
        where.push(sql.replace('?', `$${args.length}`));
    };
    if (f.status)
        add(`h.status = ?::banking_doc_status`, f.status);
    if (f.partyId)
        add(`h.party_id = ?::uuid`, f.partyId);
    if (f.counterpartyLedgerId)
        add(`h.counterparty_ledger_id = ?::uuid`, f.counterpartyLedgerId);
    if (f.cashBankLedgerId)
        add(`h.cash_bank_ledger_id = ?::uuid`, f.cashBankLedgerId);
    if (f.eitherLedgerId) {
        args.push(f.eitherLedgerId);
        where.push(`(h.cash_bank_ledger_id = $${args.length}::uuid OR h.contra_to_ledger_id = $${args.length}::uuid)`);
    }
    if (f.instrument)
        add(`h.instrument = ?::banking_instrument`, f.instrument);
    if (f.origin)
        add(`h.origin = ?::banking_origin`, f.origin);
    if (f.createdBy)
        add(`h.created_by = ?::uuid`, f.createdBy);
    if (f.onAccount)
        where.push(`h.on_account_amount > 0 AND h.counterparty_kind = 'party'`);
    if (f.from)
        add(`h.date >= ?::date`, f.from);
    if (f.to)
        add(`h.date <= ?::date`, f.to);
    if (f.onlyIds)
        add(`h.id = ANY(?::uuid[])`, f.onlyIds);
    if (f.search) {
        args.push(`%${escapeLike(f.search.trim())}%`);
        const p = `$${args.length}`;
        where.push(`(h.number ILIKE ${p} OR h.counterparty_name ILIKE ${p} OR h.reference ILIKE ${p} OR h.cheque_number ILIKE ${p} OR h.instrument_reference ILIKE ${p})`);
    }
    const whereSql = where.join(' AND ');
    const count = await client.query(`SELECT count(*)::text AS n FROM banking_documents h WHERE ${whereSql}`, args);
    const dir = f.order === 'asc' ? 'ASC' : 'DESC';
    const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM banking_documents h WHERE ${whereSql}
      ORDER BY ${SORT_COL[f.sort]} ${dir} NULLS LAST, h.date DESC, h.created_at DESC, h.id
      LIMIT ${Math.trunc(f.pageSize)} OFFSET ${Math.trunc((f.page - 1) * f.pageSize)}`, args);
    return { rows: rows.map(mapRow), total: Number(count.rows[0]?.n ?? '0') };
}
export async function insertHeader(client, companyId, docType, w, extra) {
    const { rows } = await client.query(`INSERT INTO banking_documents
       (company_id, doc_type, origin, date, cash_bank_ledger_id, contra_to_ledger_id, counterparty_kind, party_id, counterparty_ledger_id, counterparty_name,
        amount, allocated_total, on_account_amount, instrument, instrument_reference, cheque_number, cheque_date, cheque_bank,
        reference, narration, idempotency_key, idempotency_hash, created_by, updated_by, statement_txn_id)
     VALUES ($1, $2::banking_doc_type, $3::banking_origin, $4::date, $5, $23, $6::banking_counterparty_kind, $7, $8, $9,
             $10::numeric, $11::numeric, $12::numeric, $13::banking_instrument, $14, $15, $16::date, $17,
             $18, $19, $20, $21, $22, $22, $24)
     RETURNING id`, [
        companyId, docType, extra.origin, w.date, w.cashBankLedgerId, w.counterpartyKind, w.partyId, w.counterpartyLedgerId, w.counterpartyName,
        w.amount, w.allocatedTotal, w.onAccountAmount, w.instrument, w.instrumentReference, w.chequeNumber, w.chequeDate, w.chequeBank,
        w.reference, w.narration, extra.idempotencyKey ?? null, extra.idempotencyHash ?? null, extra.createdBy, w.contraToLedgerId, extra.statementTxnId ?? null,
    ]);
    return rows[0].id;
}
/** Replaces the editable fields of a draft and bumps the version. */
export async function updateDraftHeader(client, companyId, id, w, userId) {
    await client.query(`UPDATE banking_documents SET
        date = $3::date, cash_bank_ledger_id = $4, contra_to_ledger_id = $20, counterparty_kind = $5::banking_counterparty_kind, party_id = $6, counterparty_ledger_id = $7,
        counterparty_name = $8, amount = $9::numeric, allocated_total = $10::numeric, on_account_amount = $11::numeric,
        instrument = $12::banking_instrument, instrument_reference = $13, cheque_number = $14, cheque_date = $15::date, cheque_bank = $16,
        reference = $17, narration = $18, version = version + 1, updated_by = $19, updated_at = now()
      WHERE company_id = $1 AND id = $2`, [
        companyId, id, w.date, w.cashBankLedgerId, w.counterpartyKind, w.partyId, w.counterpartyLedgerId, w.counterpartyName, w.amount,
        w.allocatedTotal, w.onAccountAmount, w.instrument, w.instrumentReference, w.chequeNumber, w.chequeDate, w.chequeBank, w.reference,
        w.narration, userId, w.contraToLedgerId,
    ]);
}
export async function markDiscarded(client, companyId, id, userId) {
    await client.query(`UPDATE banking_documents SET status = 'discarded', version = version + 1, updated_by = $3, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, userId]);
}
export async function markPosted(client, companyId, id, w) {
    await client.query(`UPDATE banking_documents SET status = 'posted', number = $3, series_key = $4, financial_year_id = $5, voucher_id = $6,
            posted_by = $7, posted_at = now(), approved_by = $8, counterparty_name = $9, version = version + 1, updated_by = $7, updated_at = now()
      WHERE company_id = $1 AND id = $2`, [companyId, id, w.number, w.seriesKey, w.financialYearId, w.voucherId, w.postedBy, w.approvedBy, w.counterpartyName]);
}
export async function markVoided(client, companyId, id, userId, reason) {
    await client.query(`UPDATE banking_documents SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4, version = version + 1,
            updated_by = $3, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, userId, reason]);
}
/** T-1606 D4: a posted cheque document becomes `bounced`; the stored totals mirror the released allocations (nothing allocated, all on account). */
export async function markBounced(client, companyId, id, w, userId) {
    await client.query(`UPDATE banking_documents SET status = 'bounced', bounced_on = $3::date, bounce_reason = $4, bounce_charges = $5::numeric,
            bounce_charges_ledger_id = $6::uuid, bounce_voucher_id = $7::uuid, allocated_total = 0, on_account_amount = amount,
            version = version + 1, updated_by = $8, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, w.bouncedOn, w.reason, w.charges, w.chargesLedgerId, w.voucherId, userId]);
}
/** Reallocation of a posted document: the totals only; the voucher is untouched (D7). */
export async function updateTotals(client, companyId, id, totals, userId) {
    await client.query(`UPDATE banking_documents SET allocated_total = $3::numeric, on_account_amount = $4::numeric, version = version + 1,
            updated_by = $5, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, totals.allocatedTotal, totals.onAccountAmount, userId]);
}
export async function insertAllocations(client, companyId, documentId, rows, userId) {
    for (const r of rows) {
        await client.query(`INSERT INTO banking_allocations (company_id, banking_document_id, line_no, target_type, target_id, target_number, target_date, effect, amount, created_by)
       VALUES ($1, $2, $3, $4::banking_alloc_target, $5, $6, $7::date, $8::banking_alloc_effect, $9::numeric, $10)`, [companyId, documentId, r.lineNo, r.targetType, r.targetId, r.targetNumber, r.targetDate, r.effect, r.amount, userId]);
    }
}
const ALLOC_SELECT = `a.id, a.line_no AS "lineNo", a.target_type AS "targetType", a.target_id::text AS "targetId", a.target_number AS "targetNumber",
  a.target_date::text AS "targetDate", a.effect, a.amount::text AS amount,
  to_char(a.released_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "releasedAt", a.release_reason AS "releaseReason"`;
export async function listLiveAllocations(client, companyId, documentId) {
    const { rows } = await client.query(`SELECT ${ALLOC_SELECT} FROM banking_allocations a WHERE a.company_id = $1 AND a.banking_document_id = $2 AND a.released_at IS NULL ORDER BY a.line_no`, [companyId, documentId]);
    return rows;
}
/** Newest release first, at most `limit` (the posted document's history, D1). */
export async function listReleasedAllocations(client, companyId, documentId, limit) {
    const { rows } = await client.query(`SELECT ${ALLOC_SELECT} FROM banking_allocations a WHERE a.company_id = $1 AND a.banking_document_id = $2 AND a.released_at IS NOT NULL
      ORDER BY a.released_at DESC, a.line_no LIMIT ${Math.trunc(limit)}`, [companyId, documentId]);
    return rows;
}
/** Releases every live allocation of the document (rows are never deleted, section 9.10). */
export async function releaseLiveAllocations(client, companyId, documentId, reason, userId) {
    await client.query(`UPDATE banking_allocations SET released_at = now(), released_by = $3, release_reason = $4::banking_alloc_release
      WHERE company_id = $1 AND banking_document_id = $2 AND released_at IS NULL`, [companyId, documentId, userId, reason]);
}
/** A received cheque (receipt) with the same party, cheque number and bank on another live document (draft or posted). */
export async function findReceivedChequeDuplicates(client, companyId, f) {
    const { rows } = await client.query(`SELECT h.id, h.number FROM banking_documents h
      WHERE h.company_id = $1 AND h.doc_type = 'receipt' AND h.instrument = 'cheque' AND h.party_id = $2 AND h.cheque_number = $3
        AND h.cheque_bank IS NOT DISTINCT FROM $4 AND h.status IN ('draft','posted') AND h.id <> $5
      ORDER BY h.created_at LIMIT 5`, [companyId, f.partyId, f.chequeNumber, f.chequeBank, f.excludeId]);
    return rows;
}
/** An issued cheque leaf (payment or contra) already posted from the same bank ledger (the unique index's twin, for the friendly error). */
export async function findIssuedChequeUsed(client, companyId, f) {
    const { rows } = await client.query(`SELECT h.id, h.number FROM banking_documents h
      WHERE h.company_id = $1 AND h.cash_bank_ledger_id = $2 AND h.cheque_number = $3 AND h.instrument = 'cheque'
        AND h.doc_type IN ('payment','contra') AND h.status IN ('posted','bounced') AND h.id <> $4 LIMIT 1`, [companyId, f.cashBankLedgerId, f.chequeNumber, f.excludeId]);
    return rows[0] ?? null;
}
// ------------------------------------------------------------------ reconciliation (read)
/** D6: a live reconciliation match covering the voucher (written by T-1607; empty until then). */
export async function findLiveMatchForVoucher(client, companyId, voucherId) {
    const { rows } = await client.query(`SELECT e.match_id, m.cleared_on::text AS cleared_on
       FROM bank_recon_match_entries e
       JOIN bank_recon_matches m ON m.company_id = e.company_id AND m.id = e.match_id
      WHERE e.company_id = $1 AND e.voucher_id = $2 AND e.live AND m.status = 'live' LIMIT 1`, [companyId, voucherId]);
    return rows[0] ? { matchId: rows[0].match_id, clearedOn: rows[0].cleared_on } : null;
}
/** D2: of these documents, the ones whose voucher a live reconciliation match covers (a cheque that has cleared). */
export async function listClearedDocumentIds(client, companyId, ids, staleMatchIds = []) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT h.id::text AS id FROM banking_documents h
      WHERE h.company_id = $1 AND h.id = ANY($2::uuid[]) AND h.voucher_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM bank_recon_match_entries e JOIN bank_recon_matches m ON m.company_id = e.company_id AND m.id = e.match_id
                     WHERE e.company_id = h.company_id AND e.voucher_id = h.voucher_id AND e.live AND m.status = 'live' AND e.match_id <> ALL($3::uuid[])
                       AND e.bank_account_id = (SELECT ba.id FROM bank_accounts ba WHERE ba.company_id = h.company_id AND ba.ledger_id = h.cash_bank_ledger_id))`, [companyId, ids, staleMatchIds]);
    return rows.map((r) => r.id);
}
//# sourceMappingURL=banking.documents.repository.js.map