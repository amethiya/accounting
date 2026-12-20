import { SETTLEMENT_BASE_LIMIT } from '@books/shared';
const HEADER_COLS = {
    id: 'text',
    status: 'text',
    version: 'text',
    number: 'text',
    seriesKey: 'text',
    seriesSeq: 'num',
    financialYearId: 'text',
    date: 'date',
    paymentMode: 'text',
    paidFromLedgerId: 'text',
    partyId: 'text',
    dueDate: 'date',
    vendorName: 'text',
    vendorGstin: 'text',
    vendorSnapshotName: 'text',
    vendorSnapshotGstin: 'text',
    vendorStateCode: 'text',
    vendorRegistered: 'bool',
    vendorBillNumber: 'text',
    vendorBillKey: 'text',
    vendorBillDate: 'date',
    vendorBillFyId: 'text',
    recipientGstin: 'text',
    recipientStateCode: 'text',
    placeOfSupply: 'text',
    taxRegime: 'text',
    pricesIncludeTax: 'bool',
    roundOffEnabled: 'bool',
    reference: 'text',
    notes: 'text',
    grossTotal: 'num',
    taxableTotal: 'num',
    cgstTotal: 'num',
    sgstTotal: 'num',
    igstTotal: 'num',
    cessTotal: 'num',
    rcmTaxTotal: 'num',
    itcTotal: 'num',
    costTaxTotal: 'num',
    roundOff: 'num',
    grandTotal: 'num',
    recurringProfileId: 'text',
    recurringOccurrence: 'date',
    voucherId: 'text',
    idempotencyKey: 'text',
    idempotencyHash: 'text',
    createdBy: 'text',
    postedAt: 'ts',
    voidReason: 'text',
    createdAt: 'ts',
};
const ENUM_CAST = {
    paymentMode: '::expense_payment_mode',
    taxRegime: '::sales_tax_regime',
};
const snake = (name) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (name) => name.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
function headerSelect(alias) {
    return Object.entries(HEADER_COLS)
        .map(([key, kind]) => {
        const col = `${alias}.${snake(key)}`;
        const as = snake(key);
        if (kind === 'date')
            return `to_char(${col}, 'YYYY-MM-DD') AS ${as}`;
        if (kind === 'num')
            return `${col}::text AS ${as}`;
        if (kind === 'ts')
            return `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${as}`;
        return `${col} AS ${as}`;
    })
        .join(', ');
}
function mapRow(row) {
    const out = {};
    for (const [k, v] of Object.entries(row))
        out[camel(k)] = v;
    return out;
}
const LINE_COLS = [
    'id',
    'expense_id',
    'line_no',
    'category_id',
    'category_name',
    'ledger_id',
    'description',
    'sac_code',
    'amount',
    'tax_rate_id',
    'tax_rate',
    'cess_rate',
    'cgst_rate',
    'sgst_rate',
    'igst_rate',
    'taxable_amount',
    'cgst_amount',
    'sgst_amount',
    'igst_amount',
    'cess_amount',
    'reverse_charge',
    'itc_eligibility',
    'itc_amount',
    'cost_tax_amount',
    'line_total',
];
const LINE_NUMERIC = new Set([
    'amount',
    'tax_rate',
    'cess_rate',
    'cgst_rate',
    'sgst_rate',
    'igst_rate',
    'taxable_amount',
    'cgst_amount',
    'sgst_amount',
    'igst_amount',
    'cess_amount',
    'itc_amount',
    'cost_tax_amount',
    'line_total',
]);
const lineSelect = (alias) => LINE_COLS.map((c) => (LINE_NUMERIC.has(c) ? `${alias}.${c}::text AS ${c}` : `${alias}.${c}`)).join(', ');
export async function findHeader(client, companyId, id, forUpdate = false) {
    const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM expenses h WHERE h.company_id = $1 AND h.id = $2${forUpdate ? ' FOR UPDATE' : ''}`, [companyId, id]);
    return rows[0] ? mapRow(rows[0]) : null;
}
function writeParts(values, startAt) {
    const cols = [];
    const placeholders = [];
    const params = [];
    for (const [key, value] of Object.entries(values)) {
        if (value === undefined)
            continue;
        if (!(key in HEADER_COLS))
            throw new Error(`expenses repository: unknown header column "${key}".`);
        const k = key;
        cols.push(snake(key));
        params.push(value);
        const cast = ENUM_CAST[k] ?? (HEADER_COLS[k] === 'num' ? '::numeric' : '');
        placeholders.push(`$${startAt + params.length - 1}${cast}`);
    }
    return { cols, placeholders, params };
}
export async function insertHeader(client, companyId, values) {
    const { cols, placeholders, params } = writeParts(values, 2);
    const { rows } = await client.query(`INSERT INTO expenses (company_id, ${cols.join(', ')}) VALUES ($1, ${placeholders.join(', ')}) RETURNING id`, [companyId, ...params]);
    return rows[0].id;
}
/** Updates the given columns and always bumps `version` and `updated_*`. Returns the new version. */
export async function updateHeader(client, companyId, id, values, updatedBy) {
    const { cols, placeholders, params } = writeParts(values, 4);
    const sets = cols.map((c, i) => `${c} = ${placeholders[i]}`);
    const { rows } = await client.query(`UPDATE expenses SET ${sets.length ? `${sets.join(', ')}, ` : ''}version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING version`, [companyId, id, updatedBy, ...params]);
    return rows[0].version;
}
/** Posting stamps: status, number, voucher, poster, approver and the vendor bill's financial year (recomputed at post). */
export async function markPosted(client, companyId, id, stamp) {
    const { rows } = await client.query(`UPDATE expenses
        SET status = 'posted', number = $3, series_key = $4, series_seq = $5, financial_year_id = $6, vendor_bill_fy_id = $7,
            voucher_id = $8, posted_by = $9, posted_at = now(), approved_by = $10, version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING version`, [companyId, id, stamp.number, stamp.seriesKey, stamp.seriesSeq, stamp.financialYearId, stamp.vendorBillFyId, stamp.voucherId, stamp.postedBy, stamp.approvedBy]);
    return rows[0].version;
}
export async function markDiscarded(client, companyId, id, updatedBy) {
    await client.query(`UPDATE expenses SET status = 'discarded', version = version + 1, updated_by = $3, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, updatedBy]);
}
export async function markVoided(client, companyId, id, userId, reason) {
    await client.query(`UPDATE expenses
        SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2`, [companyId, id, userId, reason]);
}
export async function findByIdempotencyKey(client, companyId, key) {
    const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM expenses h WHERE h.company_id = $1 AND h.idempotency_key = $2`, [companyId, key]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export async function lockIdempotencyKey(client, companyId, key) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`expenses-idem:${companyId}:${key}`]);
}
export async function today(client) {
    const { rows } = await client.query(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
    return rows[0].d;
}
export async function listLines(client, companyId, expenseId) {
    const { rows } = await client.query(`SELECT ${lineSelect('l')} FROM expense_lines l WHERE l.company_id = $1 AND l.expense_id = $2 ORDER BY l.line_no`, [companyId, expenseId]);
    return rows.map((r) => mapRow(r));
}
export async function deleteLines(client, companyId, expenseId) {
    await client.query(`DELETE FROM expense_lines WHERE company_id = $1 AND expense_id = $2`, [companyId, expenseId]);
}
const WRITE_LINE_KEYS = [
    'lineNo',
    'categoryId',
    'categoryName',
    'ledgerId',
    'description',
    'sacCode',
    'amount',
    'taxRateId',
    'taxRate',
    'cessRate',
    'cgstRate',
    'sgstRate',
    'igstRate',
    'taxableAmount',
    'cgstAmount',
    'sgstAmount',
    'igstAmount',
    'cessAmount',
    'reverseCharge',
    'itcEligibility',
    'itcAmount',
    'costTaxAmount',
    'lineTotal',
];
export async function insertLines(client, companyId, expenseId, lines) {
    if (lines.length === 0)
        return;
    const params = [companyId, expenseId];
    const tuples = [];
    for (const line of lines) {
        const ph = WRITE_LINE_KEYS.map((key) => {
            params.push(line[key]);
            const cast = key === 'itcEligibility' ? '::purchase_itc_eligibility' : LINE_NUMERIC.has(snake(key)) ? '::numeric' : '';
            return `$${params.length}${cast}`;
        });
        tuples.push(`($1, $2, ${ph.join(', ')})`);
    }
    await client.query(`INSERT INTO expense_lines (company_id, expense_id, ${WRITE_LINE_KEYS.map(snake).join(', ')}) VALUES ${tuples.join(', ')}`, params);
}
const SORT_COLUMN = { date: 'h.date', number: 'h.number', grandTotal: 'h.grand_total' };
export async function listHeaders(client, companyId, f) {
    const params = [companyId];
    const where = ['h.company_id = $1'];
    const add = (sql, value) => {
        params.push(value);
        where.push(sql.replaceAll('?', `$${params.length}`));
    };
    if (f.status)
        add('h.status = ?::expense_status', f.status);
    if (f.paymentMode)
        add('h.payment_mode = ?::expense_payment_mode', f.paymentMode);
    if (f.partyId)
        add('h.party_id = ?::uuid', f.partyId);
    if (f.paidFromLedgerId)
        add('h.paid_from_ledger_id = ?::uuid', f.paidFromLedgerId);
    if (f.from)
        add('h.date >= ?::date', f.from);
    if (f.to)
        add('h.date <= ?::date', f.to);
    if (f.recurringProfileId)
        add('h.recurring_profile_id = ?::uuid', f.recurringProfileId);
    if (f.onlyIds)
        add('h.id = ANY(?::uuid[])', f.onlyIds);
    if (f.categoryId)
        add('EXISTS (SELECT 1 FROM expense_lines cl WHERE cl.company_id = h.company_id AND cl.expense_id = h.id AND cl.category_id = ?::uuid)', f.categoryId);
    if (f.hasReceipt !== undefined) {
        const exists = 'EXISTS (SELECT 1 FROM expense_receipts r WHERE r.company_id = h.company_id AND r.expense_id = h.id AND r.deleted_at IS NULL)';
        where.push(f.hasReceipt ? exists : `NOT ${exists}`);
    }
    if (f.search) {
        const like = `%${f.search.replace(/[\\%_]/g, '\\$&')}%`;
        add('(h.number ILIKE ? OR h.vendor_snapshot_name ILIKE ? OR h.vendor_bill_number ILIKE ?)', like);
    }
    const whereSql = where.join(' AND ');
    const total = await client.query(`SELECT count(*)::text AS n FROM expenses h WHERE ${whereSql}`, params);
    const dir = f.order === 'asc' ? 'ASC' : 'DESC';
    const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM expenses h WHERE ${whereSql}
      ORDER BY ${SORT_COLUMN[f.sort]} ${dir} NULLS LAST, h.created_at ${dir}, h.id
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`, params);
    return { rows: rows.map((r) => mapRow(r)), total: Number(total.rows[0]?.n ?? '0') };
}
// ---------------------------------------------------------------- readers
export async function listUserNames(client, ids) {
    const unique = [...new Set(ids)];
    if (unique.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
    return new Map(rows.map((r) => [r.id, r.full_name]));
}
/** Category names of each expense's lines, in line order (one query for a page). */
export async function listCategoryNames(client, companyId, expenseIds) {
    const out = new Map();
    if (expenseIds.length === 0)
        return out;
    const { rows } = await client.query(`SELECT expense_id, category_name FROM expense_lines WHERE company_id = $1 AND expense_id = ANY($2::uuid[]) ORDER BY expense_id, line_no`, [companyId, expenseIds]);
    for (const r of rows) {
        const list = out.get(r.expense_id) ?? [];
        list.push(r.category_name);
        out.set(r.expense_id, list);
    }
    return out;
}
const RECEIPT_COLS = `id, expense_id, file_name, content_type, size_bytes, status, uploaded_by,
            to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at`;
const mapReceipt = (r) => ({
    id: r.id,
    expenseId: r.expense_id,
    fileName: r.file_name,
    contentType: r.content_type,
    sizeBytes: r.size_bytes,
    status: r.status,
    uploadedBy: r.uploaded_by,
    createdAt: r.created_at,
});
/** Live receipts linked to the given expenses (one query), oldest first. */
export async function listReceipts(client, companyId, expenseIds) {
    if (expenseIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT ${RECEIPT_COLS} FROM expense_receipts
      WHERE company_id = $1 AND expense_id = ANY($2::uuid[]) AND deleted_at IS NULL ORDER BY created_at, id`, [companyId, expenseIds]);
    return rows.map(mapReceipt);
}
/**
 * D8: lock the named receipts (ascending id, so two saves cannot deadlock) and return them. A receipt that is
 * not live, not of this company, or linked to another expense is reported by the caller from what comes back.
 */
export async function lockReceipts(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT ${RECEIPT_COLS} FROM expense_receipts
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE`, [companyId, ids]);
    return rows.map(mapReceipt);
}
export async function countLiveReceipts(client, companyId, expenseId) {
    const { rows } = await client.query(`SELECT count(*)::text AS n FROM expense_receipts WHERE company_id = $1 AND expense_id = $2 AND deleted_at IS NULL`, [companyId, expenseId]);
    return Number(rows[0]?.n ?? '0');
}
/** D8: link an unlinked receipt to the expense (the caller checked it is live and unlinked). */
export async function linkReceipt(client, companyId, receiptId, expenseId, userId) {
    await client.query(`UPDATE expense_receipts SET expense_id = $3, linked_by = $4, linked_at = now() WHERE company_id = $1 AND id = $2 AND expense_id IS NULL AND deleted_at IS NULL`, [
        companyId,
        receiptId,
        expenseId,
        userId,
    ]);
}
export async function receiptCounts(client, companyId, expenseIds) {
    const out = new Map();
    for (const r of await listReceipts(client, companyId, expenseIds))
        if (r.expenseId)
            out.set(r.expenseId, (out.get(r.expenseId) ?? 0) + 1);
    return out;
}
/**
 * D4 and T-1501 D10: other expenses of the same vendor identity (party, else GSTIN) with the same bill key in the
 * same financial year (`fyId` null matches a null year). `statuses` picks posted (blocking) or draft (warning).
 */
export async function findDuplicateBills(client, companyId, q) {
    if (!q.partyId && !q.vendorGstin)
        return [];
    const { rows } = await client.query(`SELECT id, number, status FROM expenses
      WHERE company_id = $1 AND vendor_bill_key = $2 AND vendor_bill_fy_id IS NOT DISTINCT FROM $3::uuid AND id <> $4
        AND status = ANY($5::expense_status[])
        AND ( ($6::uuid IS NOT NULL AND party_id = $6::uuid) OR ($6::uuid IS NULL AND party_id IS NULL AND vendor_snapshot_gstin = $7) )
      ORDER BY created_at, id`, [companyId, q.key, q.fyId, q.excludeId, q.statuses, q.partyId, q.vendorGstin]);
    return rows;
}
/** D11: does the party appear on any expense that is not discarded? */
export async function partyHasExpenses(client, companyId, partyId) {
    const { rows } = await client.query(`SELECT 1 FROM expenses WHERE company_id = $1 AND party_id = $2 AND status <> 'discarded' LIMIT 1`, [companyId, partyId]);
    return rows.length > 0;
}
/** The name of a recurring profile linked from an expense, if any. */
export async function recurringProfileName(client, companyId, profileId) {
    const { rows } = await client.query(`SELECT name FROM expense_recurring_profiles WHERE company_id = $1 AND id = $2`, [companyId, profileId]);
    return rows[0]?.name ?? null;
}
/**
 * T-1602 D1: settlement base figures of payable expenses (party set, `payment_mode = 'payable'`). Expenses
 * have no credit notes, so `adjustments` is always 0.00. `ids` returns any status; otherwise posted only. Read-only.
 */
export async function listPayableSettlementBases(client, companyId, f) {
    const args = [companyId];
    const where = [`d.company_id = $1`, `d.payment_mode = 'payable'`, `d.party_id IS NOT NULL`];
    if (f.partyId) {
        args.push(f.partyId);
        where.push(`d.party_id = $${args.length}::uuid`);
    }
    if (f.ids) {
        args.push(f.ids);
        where.push(`d.id = ANY($${args.length}::uuid[])`);
    }
    else
        where.push(`d.status = 'posted'`);
    if (f.status) {
        args.push(f.status);
        where.push(`d.status = $${args.length}::expense_status`);
    }
    const { rows } = await client.query(`SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.party_id, COALESCE(d.vendor_snapshot_name, d.vendor_name, '') AS party_name,
            d.status::text AS status, d.grand_total::text AS grand_total
       FROM expenses d
      WHERE ${where.join(' AND ')}
      ORDER BY d.due_date NULLS LAST, d.date, d.number
      LIMIT ${SETTLEMENT_BASE_LIMIT}`, args);
    return rows.map((r) => ({
        id: r.id, number: r.number, date: r.date, dueDate: r.due_date, partyId: r.party_id, partyName: r.party_name,
        status: r.status, partyAmount: r.grand_total, adjustments: '0.00',
    }));
}
//# sourceMappingURL=expenses.documents.repository.js.map