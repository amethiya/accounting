const ZERO = '0';
function statuses(includeVoided) {
    return includeVoided ? ['posted', 'voided'] : ['posted'];
}
/** Sums of a purchase document's stored amounts, over posted documents only (T-1706 D1). */
const BILL_SUMS = `
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.rcm_tax_total) FILTER (WHERE d.status = 'posted'), 0)::text AS rcm_tax,
            COALESCE(SUM(d.itc_total) FILTER (WHERE d.status = 'posted'), 0)::text AS itc,
            COALESCE(SUM(d.cost_tax_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cost_tax,
            COALESCE(SUM(d.round_off) FILTER (WHERE d.status = 'posted'), 0)::text AS round_off,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total`;
const BILL_WHERE = `d.company_id = $1 AND d.doc_type = 'purchase_bill' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.supplier_id = $5::uuid)`;
const billArgs = (f) => [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.supplierId ?? null];
export async function listBills(client, f, paging) {
    const order = f.groupBy === 'supplier'
        ? 'd.supplier_name, d.supplier_id, d.date, d.series_seq, d.number, d.id'
        : 'd.date, d.series_seq, d.number, d.id';
    const { rows } = await client.query(`SELECT d.id, d.number, d.date::text AS date, d.supplier_id, d.supplier_name, d.supplier_gstin,
            d.supplier_bill_number, d.supplier_bill_date::text AS supplier_bill_date, d.tax_regime::text AS tax_regime,
            EXISTS (SELECT 1 FROM purchase_document_lines l
                     WHERE l.company_id = d.company_id AND l.document_id = d.id AND l.reverse_charge) AS reverse_charge,
            d.taxable_total::text AS taxable, d.cgst_total::text AS cgst, d.sgst_total::text AS sgst,
            d.igst_total::text AS igst, d.cess_total::text AS cess, d.rcm_tax_total::text AS rcm_tax,
            d.itc_total::text AS itc, d.cost_tax_total::text AS cost_tax, d.round_off::text AS round_off,
            d.grand_total::text AS total, d.status::text AS status, d.voucher_id
       FROM purchase_documents d
      WHERE ${BILL_WHERE}
      ORDER BY ${order}
      LIMIT $6 OFFSET $7`, [...billArgs(f), paging.limit, paging.offset]);
    return rows;
}
const ZERO_BILL_TOTALS = {
    count: ZERO,
    taxable: ZERO,
    cgst: ZERO,
    sgst: ZERO,
    igst: ZERO,
    cess: ZERO,
    rcm_tax: ZERO,
    itc: ZERO,
    cost_tax: ZERO,
    round_off: ZERO,
    total: ZERO,
};
/** The row count counts every listed row; the sums count posted documents only. */
export async function billTotals(client, f) {
    const { rows } = await client.query(`SELECT COUNT(*)::text AS count, ${BILL_SUMS}
       FROM purchase_documents d
      WHERE ${BILL_WHERE}`, billArgs(f));
    return rows[0] ?? ZERO_BILL_TOTALS;
}
/** Subtotals per month or per supplier over the whole filtered range (posted sums only). */
export async function billGroups(client, f) {
    if (f.groupBy === 'none')
        return [];
    const keyExpr = f.groupBy === 'month' ? `to_char(d.date, 'YYYY-MM')` : 'd.supplier_id::text';
    const labelExpr = f.groupBy === 'month' ? `to_char(d.date, 'YYYY-MM')` : `(array_agg(d.supplier_name ORDER BY d.date DESC, d.id))[1]`;
    const order = f.groupBy === 'month' ? 'key' : 'label, key';
    const { rows } = await client.query(`SELECT ${keyExpr} AS key, ${labelExpr} AS label, ${BILL_SUMS}
       FROM purchase_documents d
      WHERE ${BILL_WHERE}
      GROUP BY 1
      ORDER BY ${order}`, billArgs(f));
    return rows;
}
const NOTE_WHERE = `d.company_id = $1 AND d.doc_type = 'debit_note' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.supplier_id = $5::uuid)
        AND ($6::text IS NULL OR d.debit_note_kind::text = $6::text)`;
const noteArgs = (f) => [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.supplierId ?? null, f.kind ?? null];
export async function listDebitNotes(client, f, paging) {
    const { rows } = await client.query(`SELECT d.id, d.number, d.date::text AS date, d.supplier_id, d.supplier_name, d.supplier_gstin,
            d.debit_note_kind::text AS kind, d.original_bill_id, o.number AS original_bill_number, d.reason,
            d.taxable_total::text AS taxable, d.cgst_total::text AS cgst, d.sgst_total::text AS sgst,
            d.igst_total::text AS igst, d.cess_total::text AS cess, d.itc_total::text AS itc_reversed,
            d.grand_total::text AS total, d.status::text AS status
       FROM purchase_documents d
       LEFT JOIN purchase_documents o ON o.company_id = d.company_id AND o.id = d.original_bill_id
      WHERE ${NOTE_WHERE}
      ORDER BY d.date, d.series_seq, d.number, d.id
      LIMIT $7 OFFSET $8`, [...noteArgs(f), paging.limit, paging.offset]);
    return rows;
}
export async function debitNoteTotals(client, f) {
    const { rows } = await client.query(`SELECT COUNT(*)::text AS count,
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.itc_total) FILTER (WHERE d.status = 'posted'), 0)::text AS itc_reversed,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total
       FROM purchase_documents d
      WHERE ${NOTE_WHERE}`, noteArgs(f));
    return rows[0] ?? { count: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO, itc_reversed: ZERO, total: ZERO };
}
/**
 * One row per item. Purchases come from posted bill lines; returns from lines of posted debit notes of kind
 * `return` (an adjustment note is a value correction, not a return of goods). A `value` line has no quantity and
 * adds to the value columns only.
 */
const ITEM_CTE = `
  WITH per_item AS (
    SELECT l.item_id,
           (array_agg(l.item_name ORDER BY d.date DESC, d.id))[1] AS item_name,
           (array_agg(l.hsn_code ORDER BY d.date DESC, d.id))[1] AS hsn_code,
           (array_agg(l.unit ORDER BY d.date DESC, d.id))[1] AS unit,
           COALESCE(SUM(CASE WHEN d.doc_type = 'purchase_bill' AND l.line_kind = 'quantity' THEN COALESCE(l.quantity, 0) END), 0) AS purchase_qty,
           COALESCE(SUM(CASE WHEN d.doc_type = 'purchase_bill' THEN l.taxable_amount END), 0) AS purchase_taxable,
           COALESCE(SUM(CASE WHEN d.doc_type = 'debit_note' AND l.line_kind = 'quantity' THEN COALESCE(l.quantity, 0) END), 0) AS return_qty,
           COALESCE(SUM(CASE WHEN d.doc_type = 'debit_note' THEN l.taxable_amount END), 0) AS return_taxable,
           COALESCE(SUM(CASE WHEN d.doc_type = 'purchase_bill' THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END), 0) AS purchase_tax,
           COALESCE(SUM(CASE WHEN d.doc_type = 'debit_note' THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END), 0) AS return_tax,
           COUNT(DISTINCT d.id) FILTER (WHERE d.doc_type = 'purchase_bill') AS bill_count
      FROM purchase_document_lines l
      JOIN purchase_documents d ON d.company_id = l.company_id AND d.id = l.document_id
     WHERE d.company_id = $1 AND d.status = 'posted'
       AND d.date BETWEEN $2::date AND $3::date
       AND (d.doc_type = 'purchase_bill' OR (d.doc_type = 'debit_note' AND d.debit_note_kind = 'return'))
       AND ($4::uuid IS NULL OR d.supplier_id = $4::uuid)
     GROUP BY l.item_id
  )`;
const itemArgs = (f) => [f.companyId, f.dateFrom, f.dateTo, f.supplierId ?? null];
export async function listItems(client, f, paging) {
    const order = f.sort === 'name' ? 'item_name, item_id' : 'net_taxable DESC, item_name, item_id';
    const { rows } = await client.query(`${ITEM_CTE}
     SELECT item_id, item_name, hsn_code, unit, purchase_qty::text, purchase_taxable::text, return_qty::text, return_taxable::text,
            (purchase_qty - return_qty)::text AS net_qty, (purchase_taxable - return_taxable)::text AS net_taxable,
            (purchase_tax - return_tax)::text AS tax, bill_count::text
       FROM per_item
      ORDER BY ${order}
      LIMIT $5 OFFSET $6`, [...itemArgs(f), paging.limit, paging.offset]);
    return rows;
}
export async function itemTotals(client, f) {
    const { rows } = await client.query(`${ITEM_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(purchase_qty), 0)::text AS purchase_qty,
            COALESCE(SUM(purchase_taxable), 0)::text AS purchase_taxable,
            COALESCE(SUM(return_qty), 0)::text AS return_qty, COALESCE(SUM(return_taxable), 0)::text AS return_taxable,
            COALESCE(SUM(purchase_qty - return_qty), 0)::text AS net_qty,
            COALESCE(SUM(purchase_taxable - return_taxable), 0)::text AS net_taxable,
            COALESCE(SUM(purchase_tax - return_tax), 0)::text AS tax
       FROM per_item`, itemArgs(f));
    return (rows[0] ?? {
        count: ZERO,
        purchase_qty: ZERO,
        purchase_taxable: ZERO,
        return_qty: ZERO,
        return_taxable: ZERO,
        net_qty: ZERO,
        net_taxable: ZERO,
        tax: ZERO,
    });
}
const SUPPLIER_CTE = `
  WITH per_supplier AS (
    SELECT d.supplier_id,
           (array_agg(d.supplier_name ORDER BY d.date DESC, d.id))[1] AS name,
           (array_agg(d.supplier_gstin ORDER BY d.date DESC, d.id))[1] AS gstin,
           COUNT(*) FILTER (WHERE d.doc_type = 'purchase_bill') AS bill_count,
           COALESCE(SUM(d.taxable_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS taxable,
           COALESCE(SUM(d.cgst_total + d.sgst_total + d.igst_total + d.cess_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS tax,
           COALESCE(SUM(d.itc_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS itc,
           COALESCE(SUM(d.grand_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS total,
           COALESCE(SUM(d.grand_total) FILTER (WHERE d.doc_type = 'debit_note'), 0) AS returns_total
      FROM purchase_documents d
     WHERE d.company_id = $1 AND d.status = 'posted' AND d.doc_type IN ('purchase_bill', 'debit_note')
       AND d.date BETWEEN $2::date AND $3::date
     GROUP BY d.supplier_id
  )`;
export async function listSuppliers(client, f, paging) {
    const order = f.sort === 'name' ? 'name, supplier_id' : '(total - returns_total) DESC, name, supplier_id';
    const { rows } = await client.query(`${SUPPLIER_CTE}
     SELECT supplier_id, name, gstin, bill_count::text, taxable::text, tax::text, itc::text, total::text, returns_total::text,
            (total - returns_total)::text AS net_total
       FROM per_supplier
      ORDER BY ${order}
      LIMIT $4 OFFSET $5`, [f.companyId, f.dateFrom, f.dateTo, paging.limit, paging.offset]);
    return rows;
}
export async function supplierTotals(client, f) {
    const { rows } = await client.query(`${SUPPLIER_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(bill_count), 0)::text AS bill_count, COALESCE(SUM(taxable), 0)::text AS taxable,
            COALESCE(SUM(tax), 0)::text AS tax, COALESCE(SUM(itc), 0)::text AS itc, COALESCE(SUM(total), 0)::text AS total,
            COALESCE(SUM(returns_total), 0)::text AS returns_total, COALESCE(SUM(total - returns_total), 0)::text AS net_total
       FROM per_supplier`, [f.companyId, f.dateFrom, f.dateTo]);
    return rows[0] ?? { count: ZERO, bill_count: ZERO, taxable: ZERO, tax: ZERO, itc: ZERO, total: ZERO, returns_total: ZERO, net_total: ZERO };
}
// ------------------------------------------------------------ ageing bases (T-1710)
export const AGEING_PAGE = 5000;
/** One keyset page (ordered by id) of POSTED bills dated on or before `asOf`, with posted debit notes dated on or before it (T-1710 D1/D2). */
export async function listBillsForAgeing(client, companyId, asOf, partyIds, afterId) {
    const { rows } = await client.query(`SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.supplier_id AS party_id, d.supplier_name AS party_name,
            d.status::text AS status, d.grand_total::text AS total,
            COALESCE((SELECT sum(c.grand_total) FROM purchase_documents c
                       WHERE c.company_id = d.company_id AND c.original_bill_id = d.id AND c.doc_type = 'debit_note'
                         AND c.status = 'posted' AND c.date <= $2::date), 0)::text AS adjustments
       FROM purchase_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'purchase_bill' AND d.status = 'posted' AND d.date <= $2::date
        AND ($3::uuid[] IS NULL OR d.supplier_id = ANY($3::uuid[])) AND ($4::uuid IS NULL OR d.id > $4::uuid)
      ORDER BY d.id
      LIMIT ${AGEING_PAGE}`, [companyId, asOf, partyIds, afterId]);
    return rows;
}
//# sourceMappingURL=purchase.reports.repository.js.map