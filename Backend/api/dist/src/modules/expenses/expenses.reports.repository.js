/**
 * T-1707 - read-only SQL behind the expense registers. Expenses owns its tables, so the SQL lives here; the
 * reports module reaches it only through `expenses.reports.service.ts`. Every query filters `company_id` first and
 * every total is a SQL `SUM` over NUMERIC. Registers read expense DOCUMENTS (not their voucher type), so they do
 * not depend on Q-EXP-01. Dates and numerics are cast to text so the driver never turns them into `Date`/`number`.
 */
/** Line total net of reverse-charge tax (RCM tax is payable to government, not an expense cost; matches expenses.grand_total). */
const NET_LINE_TOTAL = `l.line_total - CASE WHEN l.reverse_charge THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount ELSE 0 END`;
const ZERO = '0';
function statuses(includeVoided) {
    return includeVoided ? ['posted', 'voided'] : ['posted'];
}
/** An expense matches `categoryId` when ANY of its lines is in that category. */
const EXPENSE_WHERE = `e.company_id = $1 AND e.status::text = ANY($2::text[])
        AND e.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR e.party_id = $5::uuid)
        AND ($6::text IS NULL OR e.payment_mode::text = $6::text)
        AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM expense_lines f
                                          WHERE f.company_id = e.company_id AND f.expense_id = e.id AND f.category_id = $7::uuid))`;
const expenseArgs = (f) => [
    f.companyId,
    statuses(f.includeVoided),
    f.dateFrom,
    f.dateTo,
    f.supplierId ?? null,
    f.paymentMode ?? null,
    f.categoryId ?? null,
];
export async function listExpenses(client, f, maxCategories, paging) {
    const { rows } = await client.query(`SELECT e.id, e.number, e.date::text AS date, e.payment_mode::text AS payment_mode, e.party_id AS supplier_id,
            COALESCE(e.vendor_snapshot_name, e.vendor_name) AS vendor_name,
            COALESCE(e.vendor_snapshot_gstin, e.vendor_gstin) AS vendor_gstin, e.vendor_bill_number,
            COALESCE((SELECT array_agg(c.name ORDER BY c.name)
                        FROM (SELECT DISTINCT l.category_name AS name FROM expense_lines l
                               WHERE l.company_id = e.company_id AND l.expense_id = e.id
                               ORDER BY l.category_name LIMIT $10) c), '{}') AS categories,
            (SELECT COUNT(DISTINCT l.category_id) FROM expense_lines l
              WHERE l.company_id = e.company_id AND l.expense_id = e.id)::text AS category_count,
            e.taxable_total::text AS taxable, e.cgst_total::text AS cgst, e.sgst_total::text AS sgst,
            e.igst_total::text AS igst, e.cess_total::text AS cess, e.rcm_tax_total::text AS rcm_tax,
            e.itc_total::text AS itc, e.grand_total::text AS total, e.status::text AS status, e.voucher_id
       FROM expenses e
      WHERE ${EXPENSE_WHERE}
      ORDER BY e.date, e.series_seq, e.number, e.id
      LIMIT $8 OFFSET $9`, [...expenseArgs(f), paging.limit, paging.offset, maxCategories]);
    return rows;
}
const EXPENSE_SUMS = `
            COALESCE(SUM(e.taxable_total) FILTER (WHERE e.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(e.cgst_total) FILTER (WHERE e.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(e.sgst_total) FILTER (WHERE e.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(e.igst_total) FILTER (WHERE e.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(e.cess_total) FILTER (WHERE e.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(e.rcm_tax_total) FILTER (WHERE e.status = 'posted'), 0)::text AS rcm_tax,
            COALESCE(SUM(e.itc_total) FILTER (WHERE e.status = 'posted'), 0)::text AS itc,
            COALESCE(SUM(e.grand_total) FILTER (WHERE e.status = 'posted'), 0)::text AS total`;
/** The row count counts every listed row; the sums count posted expenses only. */
export async function expenseTotals(client, f) {
    const { rows } = await client.query(`SELECT COUNT(*)::text AS count, ${EXPENSE_SUMS}
       FROM expenses e
      WHERE ${EXPENSE_WHERE}`, expenseArgs(f));
    return rows[0] ?? { count: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO, rcm_tax: ZERO, itc: ZERO, total: ZERO };
}
/**
 * `month` groups whole expenses. `category` groups LINES: every line of a matching expense adds to its own
 * category (a `categoryId` filter keeps only that category's lines), and posted lines only.
 */
export async function expenseGroups(client, f) {
    if (f.groupBy === 'none')
        return [];
    if (f.groupBy === 'month') {
        const { rows } = await client.query(`SELECT to_char(e.date, 'YYYY-MM') AS key, to_char(e.date, 'YYYY-MM') AS label, ${EXPENSE_SUMS}
         FROM expenses e
        WHERE ${EXPENSE_WHERE}
        GROUP BY 1
        ORDER BY 1`, expenseArgs(f));
        return rows;
    }
    const { rows } = await client.query(`SELECT l.category_id::text AS key, (array_agg(l.category_name ORDER BY e.date DESC, e.id))[1] AS label,
            COALESCE(SUM(l.taxable_amount) FILTER (WHERE e.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(l.cgst_amount) FILTER (WHERE e.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(l.sgst_amount) FILTER (WHERE e.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(l.igst_amount) FILTER (WHERE e.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(l.cess_amount) FILTER (WHERE e.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(CASE WHEN l.reverse_charge THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END)
                     FILTER (WHERE e.status = 'posted'), 0)::text AS rcm_tax,
            COALESCE(SUM(l.itc_amount) FILTER (WHERE e.status = 'posted'), 0)::text AS itc,
            COALESCE(SUM(${NET_LINE_TOTAL}) FILTER (WHERE e.status = 'posted'), 0)::text AS total
       FROM expenses e
       JOIN expense_lines l ON l.company_id = e.company_id AND l.expense_id = e.id
      WHERE ${EXPENSE_WHERE} AND ($7::uuid IS NULL OR l.category_id = $7::uuid)
      GROUP BY l.category_id
      ORDER BY label, key`, expenseArgs(f));
    return rows;
}
const CATEGORY_CTE = `
  WITH per_category AS (
    SELECT l.category_id,
           (array_agg(l.category_name ORDER BY e.date DESC, e.id))[1] AS name,
           COUNT(DISTINCT e.id) AS expense_count,
           COALESCE(SUM(l.taxable_amount), 0) AS taxable,
           COALESCE(SUM(l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount), 0) AS tax,
           COALESCE(SUM(l.itc_amount), 0) AS itc,
           COALESCE(SUM(${NET_LINE_TOTAL}), 0) AS total
      FROM expense_lines l
      JOIN expenses e ON e.company_id = l.company_id AND e.id = l.expense_id
     WHERE e.company_id = $1 AND e.status = 'posted' AND e.date BETWEEN $2::date AND $3::date
     GROUP BY l.category_id
  )`;
const categoryArgs = (f) => [f.companyId, f.dateFrom, f.dateTo];
export async function listCategories(client, f, paging) {
    const order = f.sort === 'name' ? 'p.name, p.category_id' : 'p.total DESC, p.name, p.category_id';
    const { rows } = await client.query(`${CATEGORY_CTE}
     SELECT p.category_id, p.name, p.expense_count::text, p.taxable::text, p.tax::text, p.itc::text, p.total::text
       FROM per_category p
      ORDER BY ${order}
      LIMIT $4 OFFSET $5`, [...categoryArgs(f), paging.limit, paging.offset]);
    return rows;
}
/** `expense_count` here is the number of distinct posted expenses (not the sum of per-category counts). */
export async function categoryTotals(client, f) {
    const { rows } = await client.query(`${CATEGORY_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(taxable), 0)::text AS taxable, COALESCE(SUM(tax), 0)::text AS tax,
            COALESCE(SUM(itc), 0)::text AS itc, COALESCE(SUM(total), 0)::text AS total,
            (SELECT COUNT(*) FROM expenses e WHERE e.company_id = $1 AND e.status = 'posted'
                AND e.date BETWEEN $2::date AND $3::date
                AND EXISTS (SELECT 1 FROM expense_lines l WHERE l.company_id = e.company_id AND l.expense_id = e.id))::text AS expense_count
       FROM per_category`, categoryArgs(f));
    return rows[0] ?? { count: ZERO, expense_count: ZERO, taxable: ZERO, tax: ZERO, itc: ZERO, total: ZERO };
}
/** One row per (category, month) holding posted line totals, for the given categories. */
export async function categoryMonthly(client, f, categoryIds) {
    if (categoryIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT l.category_id, to_char(e.date, 'YYYY-MM') AS month, SUM(${NET_LINE_TOTAL})::text AS total
       FROM expense_lines l
       JOIN expenses e ON e.company_id = l.company_id AND e.id = l.expense_id
      WHERE e.company_id = $1 AND e.status = 'posted' AND e.date BETWEEN $2::date AND $3::date
        AND l.category_id = ANY($4::uuid[])
      GROUP BY l.category_id, 2`, [f.companyId, f.dateFrom, f.dateTo, categoryIds]);
    return rows;
}
/** Posted line totals per month over every category (the totals row of the monthly columns). */
export async function monthlyTotals(client, f) {
    const { rows } = await client.query(`SELECT to_char(e.date, 'YYYY-MM') AS month, SUM(${NET_LINE_TOTAL})::text AS total
       FROM expense_lines l
       JOIN expenses e ON e.company_id = l.company_id AND e.id = l.expense_id
      WHERE e.company_id = $1 AND e.status = 'posted' AND e.date BETWEEN $2::date AND $3::date
      GROUP BY 1`, [f.companyId, f.dateFrom, f.dateTo]);
    return rows;
}
/** Posted expenses in range whose round-off is not zero (the category summary leaves round-off out). */
export async function roundOffCount(client, f) {
    const { rows } = await client.query(`SELECT COUNT(*)::text AS n FROM expenses e
      WHERE e.company_id = $1 AND e.status = 'posted' AND e.date BETWEEN $2::date AND $3::date AND e.round_off <> 0`, [f.companyId, f.dateFrom, f.dateTo]);
    return Number(rows[0]?.n ?? 0);
}
// ------------------------------------------------------------ ageing bases (T-1710)
export const AGEING_PAGE = 5000;
/** One keyset page (ordered by id) of POSTED payable expenses (party set, `payment_mode = 'payable'`) dated on or before `asOf` (T-1710 D2). */
export async function listPayablesForAgeing(client, companyId, asOf, partyIds, afterId) {
    const { rows } = await client.query(`SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.party_id,
            COALESCE(d.vendor_snapshot_name, d.vendor_name, '') AS party_name, d.status::text AS status, d.grand_total::text AS total
       FROM expenses d
      WHERE d.company_id = $1 AND d.payment_mode = 'payable' AND d.party_id IS NOT NULL AND d.status = 'posted' AND d.date <= $2::date
        AND ($3::uuid[] IS NULL OR d.party_id = ANY($3::uuid[])) AND ($4::uuid IS NULL OR d.id > $4::uuid)
      ORDER BY d.id
      LIMIT ${AGEING_PAGE}`, [companyId, asOf, partyIds, afterId]);
    return rows;
}
//# sourceMappingURL=expenses.reports.repository.js.map