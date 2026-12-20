import { STATEMENT_LOW_CONFIDENCE } from '../../config/constants.js';
import { escapeLike } from '../../lib/sql.js';
const INSERT_CHUNK = 500;
const COLUMNS = [
    'company_id',
    'upload_id',
    'bank_account_id',
    'seq',
    'page',
    'source_row',
    'txn_date',
    'narration',
    'reference',
    'debit',
    'credit',
    'running_balance',
    'confidence',
    'balance_mismatch',
    'channel',
    'detected_party_raw',
    'detected_party_vpa',
    'detected_party_id',
    'detection_score',
    'side',
    'duplicate_of_txn_id',
    'fingerprint',
];
/** Bulk insert in chunks of 500 rows (T-0402 step 3). `side_source` takes its default, `auto`. */
export async function insertTxns(client, companyId, txns) {
    for (let start = 0; start < txns.length; start += INSERT_CHUNK) {
        const chunk = txns.slice(start, start + INSERT_CHUNK);
        const params = [];
        const tuples = chunk.map((txn) => {
            const values = [
                companyId,
                txn.uploadId,
                txn.bankAccountId,
                txn.seq,
                txn.page,
                txn.sourceRow,
                txn.txnDate,
                txn.narration,
                txn.reference,
                txn.debit,
                txn.credit,
                txn.runningBalance,
                txn.confidence,
                txn.balanceMismatch,
                txn.channel,
                txn.detectedPartyRaw,
                txn.detectedPartyVpa,
                txn.detectedPartyId,
                txn.detectionScore,
                txn.side,
                txn.duplicateOfTxnId,
                txn.fingerprint,
            ];
            const placeholders = values.map((value) => {
                params.push(value);
                return `$${params.length}`;
            });
            return `(${placeholders.join(', ')})`;
        });
        await client.query(`INSERT INTO statement_txns (${COLUMNS.join(', ')}) VALUES ${tuples.join(', ')}`, params);
    }
}
/**
 * For each fingerprint, the EARLIEST existing row (by created_at, then seq) in
 * the same company and bank account, in a parsed upload other than `uploadId`
 * (M2-D10b).
 */
export async function findDuplicateCandidates(client, companyId, bankAccountId, uploadId, fingerprints) {
    const found = new Map();
    if (fingerprints.length === 0)
        return found;
    const { rows } = await client.query(`SELECT DISTINCT ON (t.fingerprint) t.fingerprint, t.id
       FROM statement_txns t
       JOIN statement_uploads u ON u.id = t.upload_id
      WHERE t.company_id = $1 AND t.bank_account_id = $2 AND u.company_id = $1
        AND u.status = 'parsed' AND t.upload_id <> $3 AND t.fingerprint = ANY($4::text[])
      ORDER BY t.fingerprint, t.created_at ASC, t.seq ASC`, [companyId, bankAccountId, uploadId, fingerprints]);
    for (const row of rows)
        found.set(row.fingerprint, row.id);
    return found;
}
/** How many of an upload's txns a user has assigned to a party (blocks discard). */
export async function countAssignedForUpload(client, companyId, uploadId) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND upload_id = $2 AND assigned_party_id IS NOT NULL`, [companyId, uploadId]);
    return rows[0]?.count ?? 0;
}
/**
 * Discard: rows in OTHER uploads that were flagged as duplicates of this
 * upload's rows stop being duplicates (otherwise they would stay hidden with
 * nothing visible behind them). Only the flag is cleared — never an extracted
 * column. Returns how many rows were cleared.
 */
export async function clearDuplicatesPointingInto(client, companyId, uploadId) {
    const result = await client.query(`UPDATE statement_txns SET duplicate_of_txn_id = NULL, updated_at = now()
      WHERE company_id = $1 AND upload_id <> $2
        AND duplicate_of_txn_id IN (SELECT id FROM statement_txns WHERE company_id = $1 AND upload_id = $2)`, [companyId, uploadId]);
    return result.rowCount ?? 0;
}
// ------------------------------------------------------------------- T-0403
/**
 * THE visible-txn predicate, defined once: every txn read and write joins
 * `statement_uploads` and requires `status = 'parsed'`, so rows of discarded,
 * failed or in-flight uploads are invisible and unassignable.
 */
export const VISIBLE_TXNS = `statement_txns t
  JOIN statement_uploads u ON u.id = t.upload_id AND u.status = 'parsed' AND u.company_id = t.company_id`;
/**
 * The ONE WHERE-clause builder behind the list, its summary and every
 * filter-mode selection, so they cannot drift apart. Duplicates are excluded
 * unless `flags === 'duplicate'` (M2-D10).
 */
export function buildTxnWhere(companyId, filter) {
    const params = [companyId];
    const conditions = ['t.company_id = $1'];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.uploadId)
        add('t.upload_id = ?', filter.uploadId);
    if (filter.bankAccountId)
        add('t.bank_account_id = ?', filter.bankAccountId);
    if (filter.detectedPartyId === 'none')
        conditions.push('t.detected_party_id IS NULL');
    else if (filter.detectedPartyId)
        add('t.detected_party_id = ?', filter.detectedPartyId);
    if (filter.assignedPartyId)
        add('t.assigned_party_id = ?', filter.assignedPartyId);
    if (filter.assignment === 'unassigned')
        conditions.push('t.assigned_party_id IS NULL');
    else if (filter.assignment === 'assigned')
        conditions.push('t.assigned_party_id IS NOT NULL');
    if (filter.direction === 'debit')
        conditions.push('t.debit IS NOT NULL');
    else if (filter.direction === 'credit')
        conditions.push('t.credit IS NOT NULL');
    if (filter.side)
        add('t.side = ?::statement_side', filter.side);
    if (filter.dateFrom)
        add('t.txn_date >= ?::date', filter.dateFrom);
    if (filter.dateTo)
        add('t.txn_date <= ?::date', filter.dateTo);
    if (filter.flags === 'low_confidence')
        add('t.confidence < ?::numeric', STATEMENT_LOW_CONFIDENCE);
    if (filter.flags === 'balance_mismatch')
        conditions.push('t.balance_mismatch');
    if (filter.posting === 'posted')
        conditions.push('t.voucher_id IS NOT NULL');
    else if (filter.posting === 'unposted')
        conditions.push('t.voucher_id IS NULL');
    if (filter.flags === 'duplicate')
        conditions.push('t.duplicate_of_txn_id IS NOT NULL');
    else
        conditions.push('t.duplicate_of_txn_id IS NULL');
    if (filter.search) {
        params.push(`%${escapeLike(filter.search)}%`);
        const n = params.length;
        conditions.push(`(t.narration ILIKE $${n} OR t.reference ILIKE $${n} OR t.detected_party_raw ILIKE $${n})`);
    }
    return { sql: `WHERE ${conditions.join(' AND ')}`, params };
}
function mapTxn(row) {
    return {
        id: row.id,
        uploadId: row.upload_id,
        bankAccountId: row.bank_account_id,
        bankAccountName: row.bank_account_name,
        seq: row.seq,
        page: row.page,
        txnDate: row.txn_date,
        narration: row.narration,
        reference: row.reference,
        debit: row.debit,
        credit: row.credit,
        runningBalance: row.running_balance,
        confidence: row.confidence,
        balanceMismatch: row.balance_mismatch,
        channel: row.channel,
        detectedPartyRaw: row.detected_party_raw,
        detectedPartyId: row.detected_party_id,
        detectedPartyName: row.detected_party_name,
        assignedPartyId: row.assigned_party_id,
        assignedPartyName: row.assigned_party_name,
        assignedById: row.assigned_by,
        assignedByName: row.assigned_by_name,
        assignedAt: row.assigned_at ? new Date(row.assigned_at).toISOString() : null,
        side: row.side,
        sideSource: row.side_source,
        duplicateOfTxnId: row.duplicate_of_txn_id,
        duplicateOfUploadId: row.duplicate_of_upload_id,
        voucherId: row.voucher_id,
        postedAt: row.posted_at ? new Date(row.posted_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
    };
}
// Dates as text (no JS Date, no timezone); money is the NUMERIC string node-pg returns.
const TXN_SELECT = `SELECT t.id, t.upload_id, t.bank_account_id, ba.name AS bank_account_name, t.seq, t.page,
  to_char(t.txn_date, 'YYYY-MM-DD') AS txn_date, t.narration, t.reference, t.debit, t.credit, t.running_balance,
  t.confidence::text AS confidence, t.balance_mismatch, t.channel, t.detected_party_raw,
  t.detected_party_id, dp.name AS detected_party_name, t.assigned_party_id, ap.name AS assigned_party_name,
  t.assigned_by, ab.full_name AS assigned_by_name, t.assigned_at, t.side, t.side_source,
  t.duplicate_of_txn_id, dt.upload_id AS duplicate_of_upload_id, t.voucher_id, t.posted_at, t.created_at
  FROM ${VISIBLE_TXNS}
  JOIN bank_accounts ba ON ba.id = t.bank_account_id
  LEFT JOIN statement_parties dp ON dp.id = t.detected_party_id
  LEFT JOIN statement_parties ap ON ap.id = t.assigned_party_id
  LEFT JOIN users ab ON ab.id = t.assigned_by
  LEFT JOIN statement_txns dt ON dt.id = t.duplicate_of_txn_id`;
export async function findVisibleTxn(client, companyId, id) {
    const { rows } = await client.query(`${TXN_SELECT} WHERE t.company_id = $1 AND t.id = $2`, [companyId, id]);
    return rows[0] ? mapTxn(rows[0]) : null;
}
export async function listTxns(client, input) {
    const where = buildTxnWhere(input.companyId, input.filter);
    const sortExpression = input.sort === 'txn_date' ? 't.txn_date' : input.sort === 'amount' ? 'COALESCE(t.debit, t.credit)' : 't.confidence';
    const { rows } = await client.query(`${TXN_SELECT} ${where.sql}
      ORDER BY ${sortExpression} ${input.sortDir}, u.created_at ASC, t.seq ASC, t.id ASC
      LIMIT $${where.params.length + 1} OFFSET $${where.params.length + 2}`, [...where.params, input.pageSize, (input.page - 1) * input.pageSize]);
    const summary = await client.query(`SELECT COUNT(*)::int AS count,
            COALESCE(SUM(t.debit), 0)::numeric(38,2)::text AS total_debit,
            COALESCE(SUM(t.credit), 0)::numeric(38,2)::text AS total_credit,
            COUNT(*) FILTER (WHERE t.voucher_id IS NOT NULL)::int AS posted
       FROM ${VISIBLE_TXNS} ${where.sql}`, where.params);
    const sums = summary.rows[0];
    return {
        rows: rows.map(mapTxn),
        summary: {
            count: sums?.count ?? 0,
            totalDebit: sums?.total_debit ?? '0.00',
            totalCredit: sums?.total_credit ?? '0.00',
            postedCount: sums?.posted ?? 0,
        },
    };
}
// Row locks in id order (no deadlocks between two bulk actions), plus a SHARE
// lock on the upload so a concurrent discard cannot slip between the check and the write.
const LOCK_CLAUSE = 'ORDER BY t.id FOR UPDATE OF t FOR SHARE OF u';
function mapLocked(row) {
    return {
        id: row.id,
        assignedPartyId: row.assigned_party_id,
        isDuplicate: row.duplicate_of_txn_id !== null,
        isPosted: row.voucher_id !== null,
        debit: row.debit,
        credit: row.credit,
    };
}
/** Locks the selected ids that are visible. A missing id is simply absent from the result. */
export async function lockVisibleTxnsByIds(client, companyId, ids) {
    const { rows } = await client.query(`SELECT t.id, t.assigned_party_id, t.duplicate_of_txn_id, t.voucher_id, t.debit, t.credit
       FROM ${VISIBLE_TXNS} WHERE t.company_id = $1 AND t.id = ANY($2::uuid[]) ${LOCK_CLAUSE}`, [companyId, ids]);
    return rows.map(mapLocked);
}
/** Locks every row matching the filter (capped one past the 10,000 limit, so an oversized match cannot be mistaken for a smaller one). */
export async function lockVisibleTxnsByFilter(client, companyId, filter, limit) {
    const where = buildTxnWhere(companyId, filter);
    const { rows } = await client.query(`SELECT t.id, t.assigned_party_id, t.duplicate_of_txn_id, t.voucher_id, t.debit, t.credit
       FROM ${VISIBLE_TXNS} ${where.sql} ${LOCK_CLAUSE} LIMIT $${where.params.length + 1}`, [...where.params, limit]);
    return rows.map(mapLocked);
}
export async function assignTxns(client, companyId, ids, partyId, userId) {
    const { rows } = await client.query(`UPDATE statement_txns
        SET assigned_party_id = $3, assigned_by = $4, assigned_at = now(), updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND assigned_party_id IS NULL AND duplicate_of_txn_id IS NULL AND voucher_id IS NULL
      RETURNING id, debit, credit`, [companyId, ids, partyId, userId]);
    return rows;
}
export async function unassignTxns(client, companyId, ids, fromPartyId) {
    const { rows } = await client.query(`UPDATE statement_txns
        SET assigned_party_id = NULL, assigned_by = NULL, assigned_at = NULL, updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND assigned_party_id = $3 AND voucher_id IS NULL
      RETURNING id, debit, credit`, [companyId, ids, fromPartyId]);
    return rows;
}
/** Locks one visible row for a side change or a duplicate clear. */
export async function lockVisibleTxn(client, companyId, id) {
    const { rows } = await client.query(`SELECT t.id, t.side, t.side_source, (t.debit IS NOT NULL) AS is_debit, t.duplicate_of_txn_id, t.voucher_id
       FROM ${VISIBLE_TXNS} WHERE t.company_id = $1 AND t.id = $2 ${LOCK_CLAUSE}`, [companyId, id]);
    const row = rows[0];
    return row
        ? {
            id: row.id,
            side: row.side,
            sideSource: row.side_source,
            isDebit: row.is_debit,
            duplicateOfTxnId: row.duplicate_of_txn_id,
            isPosted: row.voucher_id !== null,
        }
        : null;
}
export async function setTxnSide(client, companyId, id, side, sideSource) {
    await client.query(`UPDATE statement_txns SET side = $3, side_source = $4, updated_at = now() WHERE id = $1 AND company_id = $2`, [
        id,
        companyId,
        side,
        sideSource,
    ]);
}
export async function clearTxnDuplicate(client, companyId, id) {
    await client.query(`UPDATE statement_txns SET duplicate_of_txn_id = NULL, updated_at = now() WHERE id = $1 AND company_id = $2`, [id, companyId]);
}
/** Merge: every row of the source party, whatever its upload's status (no visibility predicate on purpose). */
export async function countTxnsTouchingParty(client, companyId, partyId) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND (detected_party_id = $2 OR assigned_party_id = $2)`, [companyId, partyId]);
    return rows[0]?.count ?? 0;
}
/** Merge: `assigned_by` and `assigned_at` are kept — the human decision is unchanged. */
export async function repointTxnParty(client, companyId, fromId, toId) {
    await client.query(`UPDATE statement_txns SET detected_party_id = CASE WHEN detected_party_id = $2 THEN $3::uuid ELSE detected_party_id END,
                              assigned_party_id = CASE WHEN assigned_party_id = $2 THEN $3::uuid ELSE assigned_party_id END,
                              updated_at = now()
      WHERE company_id = $1 AND (detected_party_id = $2 OR assigned_party_id = $2)`, [companyId, fromId, toId]);
}
/** Every count is LIVE and uses the visible-txn predicate. */
export async function summaryCounts(client, companyId, bankAccountId) {
    const { rows } = await client.query(`SELECT COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL)::int AS total,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NOT NULL)::int AS assigned,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL)::int AS unassigned,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL AND t.detected_party_id IS NULL)::int AS unidentified,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NOT NULL)::int AS duplicates,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL AND t.confidence < $3::numeric)::int AS low,
            COALESCE(SUM(COALESCE(t.debit, t.credit)) FILTER (WHERE t.assigned_party_id IS NOT NULL AND t.side = 'purchase'), 0)::numeric(38,2)::text AS purchase,
            COALESCE(SUM(COALESCE(t.debit, t.credit)) FILTER (WHERE t.assigned_party_id IS NOT NULL AND t.side = 'sales'), 0)::numeric(38,2)::text AS sales
       FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND ($2::uuid IS NULL OR t.bank_account_id = $2)`, [companyId, bankAccountId ?? null, STATEMENT_LOW_CONFIDENCE]);
    const row = rows[0];
    return {
        totalCount: row?.total ?? 0,
        assignedCount: row?.assigned ?? 0,
        unassignedCount: row?.unassigned ?? 0,
        unidentifiedUnassignedCount: row?.unidentified ?? 0,
        duplicateCount: row?.duplicates ?? 0,
        lowConfidenceUnassignedCount: row?.low ?? 0,
        assignedPurchaseTotal: row?.purchase ?? '0.00',
        assignedSalesTotal: row?.sales ?? '0.00',
    };
}
// ------------------------------------------------------------------- T-0803
/** Rows of an upload that are posted to the books (blocks discard, D7). Every row, whatever the upload's status. */
export async function countPostedForUpload(client, companyId, uploadId) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND upload_id = $2 AND voucher_id IS NOT NULL`, [companyId, uploadId]);
    return rows[0]?.count ?? 0;
}
/** Posted rows assigned to a statement party (blocks re-link, unlink and merge, D7). */
export async function countPostedForParty(client, companyId, partyId) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND assigned_party_id = $2 AND voucher_id IS NOT NULL`, [companyId, partyId]);
    return rows[0]?.count ?? 0;
}
const RECON_SELECT = `SELECT t.id::text AS "txnId", t.bank_account_id::text AS "bankAccountId", to_char(t.txn_date, 'YYYY-MM-DD') AS date, t.narration, t.reference, t.debit::text AS debit, t.credit::text AS credit,
       t.running_balance::text AS "runningBalance", t.upload_id::text AS "uploadId", t.seq, t.channel, t.voucher_id::text AS "voucherId"
  FROM ${VISIBLE_TXNS}`;
/** Lines of one bank account on or before `to` (and on or after `from`), or exactly `txnIds`; duplicates are left out. Oldest first, capped. */
export async function listReconTxns(client, companyId, bankAccountId, opts) {
    const params = [companyId, bankAccountId];
    const where = ['t.company_id = $1', '($2::uuid IS NULL OR t.bank_account_id = $2::uuid)', 't.duplicate_of_txn_id IS NULL'];
    if (opts.to) {
        params.push(opts.to);
        where.push(`t.txn_date <= $${params.length}::date`);
    }
    if (opts.from) {
        params.push(opts.from);
        where.push(`t.txn_date >= $${params.length}::date`);
    }
    if (opts.txnIds) {
        params.push(opts.txnIds);
        where.push(`t.id = ANY($${params.length}::uuid[])`);
    }
    const limit = opts.limit ? ` LIMIT ${Math.trunc(opts.limit)}` : '';
    const lock = opts.lock ? ' FOR UPDATE OF t' : '';
    const { rows } = await client.query(`${RECON_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.txn_date, u.parsed_at, t.seq, t.id${limit}${lock}`, params);
    return rows.map((r) => ({ ...r, seq: Number(r.seq) }));
}
/** The running balance of the last visible, non-duplicate line on or before `asOf` (by date, then the upload's parse time, then seq); null when none or it has none. */
export async function findClosingBalance(client, companyId, bankAccountId, asOf) {
    const { rows } = await client.query(`SELECT t.running_balance::text AS balance FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND t.bank_account_id = $2 AND t.duplicate_of_txn_id IS NULL AND t.txn_date <= $3::date
      ORDER BY t.txn_date DESC, u.parsed_at DESC, t.seq DESC, t.id DESC LIMIT 1`, [companyId, bankAccountId, asOf]);
    return rows[0]?.balance ?? null;
}
/** Latest line date of an account's visible lines (the reconciliation account list). */
export async function findLatestTxnDate(client, companyId, bankAccountIds) {
    if (bankAccountIds.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT t.bank_account_id::text AS id, to_char(max(t.txn_date), 'YYYY-MM-DD') AS d FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND t.bank_account_id = ANY($2::uuid[]) AND t.duplicate_of_txn_id IS NULL GROUP BY 1`, [companyId, bankAccountIds]);
    return new Map(rows.map((r) => [r.id, r.d]));
}
//# sourceMappingURL=statement.txns.repository.js.map