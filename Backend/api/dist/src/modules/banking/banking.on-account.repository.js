const COLS = `id, voucher_id AS "voucherId", party_id AS "partyId", side, line_no AS "lineNo", target_type::text AS "targetType",
  target_id AS "targetId", amount::text AS amount, effect::text AS effect,
  to_char(released_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "releasedAt", release_reason::text AS "releaseReason"`;
/** Sum of live matches per voucher. */
export async function sumLiveByVoucher(client, companyId, voucherIds) {
    const out = new Map();
    if (voucherIds.length === 0)
        return out;
    const { rows } = await client.query(`SELECT voucher_id, sum(amount)::text AS total FROM voucher_settlements
      WHERE company_id = $1 AND voucher_id = ANY($2::uuid[]) AND released_at IS NULL GROUP BY voucher_id`, [companyId, voucherIds]);
    for (const r of rows)
        out.set(r.voucher_id, r.total);
    return out;
}
export async function listLive(client, companyId, voucherId) {
    const { rows } = await client.query(`SELECT ${COLS} FROM voucher_settlements WHERE company_id = $1 AND voucher_id = $2 AND released_at IS NULL ORDER BY created_at, id`, [companyId, voucherId]);
    return rows;
}
export async function listReleased(client, companyId, voucherId, limit) {
    const { rows } = await client.query(`SELECT ${COLS} FROM voucher_settlements WHERE company_id = $1 AND voucher_id = $2 AND released_at IS NOT NULL
      ORDER BY released_at DESC, id LIMIT $3`, [companyId, voucherId, limit]);
    return rows;
}
export async function insertSettlements(client, companyId, voucher, rows, userId) {
    for (const r of rows) {
        await client.query(`INSERT INTO voucher_settlements (company_id, voucher_id, party_id, side, line_no, target_type, target_id, amount, effect, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::banking_alloc_target, $7, $8::numeric, $9::banking_alloc_effect, $10)`, [companyId, voucher.id, voucher.partyId, voucher.side, voucher.lineNo, r.targetType, r.targetId, r.amount, r.effect, userId]);
    }
}
/** Releases the given live rows (rows are never deleted, HANDOFF section 9.10). */
export async function releaseSettlements(client, companyId, ids, reason, userId) {
    if (ids.length === 0)
        return;
    await client.query(`UPDATE voucher_settlements SET released_at = now(), released_by = $3, release_reason = $4::banking_alloc_release
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND released_at IS NULL`, [companyId, ids, userId, reason]);
}
/** Live voucher matches of the given targets, for the payments panel. */
export async function listLiveByTargets(client, companyId, targetType, targetIds) {
    if (targetIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT target_id AS "targetId", voucher_id AS "voucherId", side, amount::text AS amount, effect::text AS effect
       FROM voucher_settlements
      WHERE company_id = $1 AND target_type = $2::banking_alloc_target AND target_id = ANY($3::uuid[]) AND released_at IS NULL
      ORDER BY created_at, id`, [companyId, targetType, targetIds]);
    return rows;
}
/** Live voucher matches of one target: how many and the earliest one's voucher (the void guard's message). */
export async function countLiveByTarget(client, companyId, targetType, targetId) {
    const { rows } = await client.query(`SELECT count(*)::text AS n, (array_agg(voucher_id ORDER BY created_at, id))[1]::text AS first_voucher
       FROM voucher_settlements
      WHERE company_id = $1 AND target_type = $2::banking_alloc_target AND target_id = $3 AND released_at IS NULL`, [companyId, targetType, targetId]);
    return { count: Number(rows[0]?.n ?? '0'), firstVoucherId: rows[0]?.first_voucher ?? null };
}
/** Posted Banking receipts and payments of a party counterparty that still have an amount on account. */
export async function listBankingOnAccount(client, companyId, filter) {
    const args = [companyId];
    const where = [`h.company_id = $1`, `h.status = 'posted'`, `h.doc_type IN ('receipt','payment')`, `h.counterparty_kind = 'party'`, `h.party_id IS NOT NULL`];
    where.push(filter.onlyUnsettled ? `h.on_account_amount > 0` : `h.on_account_amount >= 0`);
    if (filter.partyId) {
        args.push(filter.partyId);
        where.push(`h.party_id = $${args.length}::uuid`);
    }
    if (filter.from) {
        args.push(filter.from);
        where.push(`h.date >= $${args.length}::date`);
    }
    if (filter.to) {
        args.push(filter.to);
        where.push(`h.date <= $${args.length}::date`);
    }
    const { rows } = await client.query(`SELECT h.id, h.voucher_id AS "voucherId", h.number, h.date::text AS date, h.doc_type::text AS "docType", h.party_id AS "partyId",
            h.amount::text AS amount, h.allocated_total::text AS "allocatedTotal", h.on_account_amount::text AS "onAccountAmount", h.narration
       FROM banking_documents h WHERE ${where.join(' AND ')} AND h.voucher_id IS NOT NULL
      ORDER BY h.date DESC, h.number DESC, h.id`, args);
    return rows;
}
//# sourceMappingURL=banking.on-account.repository.js.map