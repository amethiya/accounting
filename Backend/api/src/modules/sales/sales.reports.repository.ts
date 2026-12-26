import type { PoolClient } from 'pg';

/**
 * T-1706 D8 - read-only SQL behind the sales registers. Sales owns its tables, so the SQL lives here; the
 * reports module reaches it only through `sales.reports.service.ts`. Every query filters `company_id` first, and
 * every total is a SQL `SUM` over NUMERIC (never a JS float). Dates and numerics are cast to text so the driver
 * never turns them into `Date`/`number`.
 */

export interface RangeArgs {
  companyId: string;
  dateFrom: string;
  dateTo: string;
}

export interface Paging {
  limit: number;
  offset: number;
}

const ZERO = '0';

// ------------------------------------------------------------ sales register

export interface RegisterRowRecord {
  id: string;
  number: string | null;
  date: string;
  due_date: string | null;
  customer_id: string;
  customer_name: string;
  customer_gstin: string | null;
  tax_regime: 'intra' | 'inter';
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  round_off: string;
  tcs: string;
  total: string;
  status: 'posted' | 'voided';
  voucher_id: string | null;
}

export interface SalesRegisterFilter extends RangeArgs {
  customerId: string | undefined;
  includeVoided: boolean;
  groupBy: 'none' | 'month' | 'customer';
}

function statuses(includeVoided: boolean): string[] {
  return includeVoided ? ['posted', 'voided'] : ['posted'];
}

export async function listSalesRegister(client: PoolClient, f: SalesRegisterFilter, paging: Paging): Promise<RegisterRowRecord[]> {
  const order =
    f.groupBy === 'customer'
      ? 'd.customer_name, d.customer_id, d.date, d.series_seq, d.number, d.id'
      : 'd.date, d.series_seq, d.number, d.id';
  const { rows } = await client.query<RegisterRowRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.customer_id, d.customer_name,
            d.customer_gstin, d.tax_regime::text AS tax_regime, d.taxable_total::text AS taxable,
            d.cgst_total::text AS cgst, d.sgst_total::text AS sgst, d.igst_total::text AS igst,
            d.cess_total::text AS cess, d.round_off::text AS round_off, d.tcs_amount::text AS tcs, d.grand_total::text AS total,
            d.status::text AS status, d.voucher_id
       FROM sales_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'sales_invoice' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.customer_id = $5::uuid)
      ORDER BY ${order}
      LIMIT $6 OFFSET $7`,
    [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.customerId ?? null, paging.limit, paging.offset],
  );
  return rows;
}

export interface RegisterTotalsRecord {
  count: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  round_off: string;
  tcs: string;
  total: string;
}

/** Row count counts every listed row; the sums count posted documents only (D1). */
export async function salesRegisterTotals(client: PoolClient, f: SalesRegisterFilter): Promise<RegisterTotalsRecord> {
  const { rows } = await client.query<RegisterTotalsRecord>(
    `SELECT COUNT(*)::text AS count,
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.round_off) FILTER (WHERE d.status = 'posted'), 0)::text AS round_off,
            COALESCE(SUM(d.tcs_amount) FILTER (WHERE d.status = 'posted'), 0)::text AS tcs,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total
       FROM sales_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'sales_invoice' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.customer_id = $5::uuid)`,
    [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.customerId ?? null],
  );
  return rows[0] ?? { count: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO, round_off: ZERO, tcs: ZERO, total: ZERO };
}

export interface GroupRecord extends Omit<RegisterTotalsRecord, 'count'> {
  key: string;
  label: string;
}

/** Subtotals per month or per customer over the whole filtered range (posted sums only). */
export async function salesRegisterGroups(client: PoolClient, f: SalesRegisterFilter): Promise<GroupRecord[]> {
  if (f.groupBy === 'none') return [];
  const keyExpr = f.groupBy === 'month' ? `to_char(d.date, 'YYYY-MM')` : 'd.customer_id::text';
  const labelExpr = f.groupBy === 'month' ? `to_char(d.date, 'YYYY-MM')` : `(array_agg(d.customer_name ORDER BY d.date DESC, d.id))[1]`;
  const order = f.groupBy === 'month' ? 'key' : 'label, key';
  const { rows } = await client.query<GroupRecord>(
    `SELECT ${keyExpr} AS key, ${labelExpr} AS label,
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.round_off) FILTER (WHERE d.status = 'posted'), 0)::text AS round_off,
            COALESCE(SUM(d.tcs_amount) FILTER (WHERE d.status = 'posted'), 0)::text AS tcs,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total
       FROM sales_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'sales_invoice' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.customer_id = $5::uuid)
      GROUP BY 1
      ORDER BY ${order}`,
    [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.customerId ?? null],
  );
  return rows;
}

// ----------------------------------------------------------- returns register

export interface ReturnRowRecord {
  id: string;
  number: string | null;
  date: string;
  customer_id: string;
  customer_name: string;
  customer_gstin: string | null;
  kind: 'return' | 'adjustment' | null;
  original_invoice_id: string | null;
  original_invoice_number: string | null;
  reason: string | null;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  total: string;
  status: 'posted' | 'voided';
}

export interface ReturnsFilter extends RangeArgs {
  customerId: string | undefined;
  kind: 'return' | 'adjustment' | undefined;
  includeVoided: boolean;
}

const RETURNS_WHERE = `d.company_id = $1 AND d.doc_type = 'credit_note' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.customer_id = $5::uuid)
        AND ($6::text IS NULL OR d.credit_note_kind::text = $6::text)`;

const returnsArgs = (f: ReturnsFilter): unknown[] => [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.customerId ?? null, f.kind ?? null];

export async function listReturns(client: PoolClient, f: ReturnsFilter, paging: Paging): Promise<ReturnRowRecord[]> {
  const { rows } = await client.query<ReturnRowRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.customer_id, d.customer_name, d.customer_gstin,
            d.credit_note_kind::text AS kind, d.original_invoice_id, o.number AS original_invoice_number, d.reason,
            d.taxable_total::text AS taxable, d.cgst_total::text AS cgst, d.sgst_total::text AS sgst,
            d.igst_total::text AS igst, d.cess_total::text AS cess, d.grand_total::text AS total, d.status::text AS status
       FROM sales_documents d
       LEFT JOIN sales_documents o ON o.company_id = d.company_id AND o.id = d.original_invoice_id
      WHERE ${RETURNS_WHERE}
      ORDER BY d.date, d.series_seq, d.number, d.id
      LIMIT $7 OFFSET $8`,
    [...returnsArgs(f), paging.limit, paging.offset],
  );
  return rows;
}

export async function returnsTotals(client: PoolClient, f: ReturnsFilter): Promise<Omit<RegisterTotalsRecord, 'round_off' | 'tcs'>> {
  const { rows } = await client.query<Omit<RegisterTotalsRecord, 'round_off' | 'tcs'>>(
    `SELECT COUNT(*)::text AS count,
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total
       FROM sales_documents d
      WHERE ${RETURNS_WHERE}`,
    returnsArgs(f),
  );
  return rows[0] ?? { count: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO, total: ZERO };
}

// ------------------------------------------------------------- item-wise sales

export interface ItemRowRecord {
  item_id: string;
  item_name: string;
  hsn_code: string | null;
  unit: string;
  sales_qty: string;
  sales_taxable: string;
  return_qty: string;
  return_taxable: string;
  net_qty: string;
  net_taxable: string;
  tax: string;
  invoice_count: string;
}

export interface ItemFilter extends RangeArgs {
  customerId: string | undefined;
  sort: 'netTaxable' | 'name';
}

/**
 * One row per item. Sales come from posted invoice lines; returns from lines of posted credit notes of kind
 * `return` (an adjustment note is a value correction, not a return of goods). A `value` line has no quantity and
 * adds to the value columns only.
 */
const ITEM_CTE = `
  WITH per_item AS (
    SELECT l.item_id,
           (array_agg(l.item_name ORDER BY d.date DESC, d.id))[1] AS item_name,
           (array_agg(l.hsn_code ORDER BY d.date DESC, d.id))[1] AS hsn_code,
           -- Quantities are in the item's own unit, free goods included, whatever unit a line was typed in.
           COALESCE((array_agg(l.unit ORDER BY d.date DESC, d.id) FILTER (WHERE l.unit_factor = 1))[1], (SELECT i.unit FROM items i WHERE i.company_id = $1 AND i.id = l.item_id)) AS unit,
           COALESCE(SUM(CASE WHEN d.doc_type = 'sales_invoice' AND l.line_kind = 'quantity' THEN COALESCE(l.stock_quantity, 0) END), 0) AS sales_qty,
           COALESCE(SUM(CASE WHEN d.doc_type = 'sales_invoice' THEN l.taxable_amount END), 0) AS sales_taxable,
           COALESCE(SUM(CASE WHEN d.doc_type = 'credit_note' AND l.line_kind = 'quantity' THEN COALESCE(l.stock_quantity, 0) END), 0) AS return_qty,
           COALESCE(SUM(CASE WHEN d.doc_type = 'credit_note' THEN l.taxable_amount END), 0) AS return_taxable,
           COALESCE(SUM(CASE WHEN d.doc_type = 'sales_invoice' THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END), 0) AS sales_tax,
           COALESCE(SUM(CASE WHEN d.doc_type = 'credit_note' THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END), 0) AS return_tax,
           COUNT(DISTINCT d.id) FILTER (WHERE d.doc_type = 'sales_invoice') AS invoice_count
      FROM sales_document_lines l
      JOIN sales_documents d ON d.company_id = l.company_id AND d.id = l.document_id
     WHERE d.company_id = $1 AND d.status = 'posted'
       AND d.date BETWEEN $2::date AND $3::date
       AND (d.doc_type = 'sales_invoice' OR (d.doc_type = 'credit_note' AND d.credit_note_kind = 'return'))
       AND ($4::uuid IS NULL OR d.customer_id = $4::uuid)
     GROUP BY l.item_id
  )`;

const itemArgs = (f: ItemFilter): unknown[] => [f.companyId, f.dateFrom, f.dateTo, f.customerId ?? null];

export async function listItems(client: PoolClient, f: ItemFilter, paging: Paging): Promise<ItemRowRecord[]> {
  const order = f.sort === 'name' ? 'item_name, item_id' : '(sales_taxable - return_taxable) DESC, item_name, item_id';
  const { rows } = await client.query<ItemRowRecord>(
    `${ITEM_CTE}
     SELECT item_id, item_name, hsn_code, unit, sales_qty::text, sales_taxable::text, return_qty::text, return_taxable::text,
            (sales_qty - return_qty)::text AS net_qty, (sales_taxable - return_taxable)::text AS net_taxable,
            (sales_tax - return_tax)::text AS tax, invoice_count::text
       FROM per_item
      ORDER BY ${order}
      LIMIT $5 OFFSET $6`,
    [...itemArgs(f), paging.limit, paging.offset],
  );
  return rows;
}

export interface ItemTotalsRecord {
  count: string;
  sales_qty: string;
  sales_taxable: string;
  return_qty: string;
  return_taxable: string;
  net_qty: string;
  net_taxable: string;
  tax: string;
}

export async function itemTotals(client: PoolClient, f: ItemFilter): Promise<ItemTotalsRecord> {
  const { rows } = await client.query<ItemTotalsRecord>(
    `${ITEM_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(sales_qty), 0)::text AS sales_qty, COALESCE(SUM(sales_taxable), 0)::text AS sales_taxable,
            COALESCE(SUM(return_qty), 0)::text AS return_qty, COALESCE(SUM(return_taxable), 0)::text AS return_taxable,
            COALESCE(SUM(sales_qty - return_qty), 0)::text AS net_qty,
            COALESCE(SUM(sales_taxable - return_taxable), 0)::text AS net_taxable,
            COALESCE(SUM(sales_tax - return_tax), 0)::text AS tax
       FROM per_item`,
    itemArgs(f),
  );
  return rows[0] ?? { count: ZERO, sales_qty: ZERO, sales_taxable: ZERO, return_qty: ZERO, return_taxable: ZERO, net_qty: ZERO, net_taxable: ZERO, tax: ZERO };
}

// ----------------------------------------------------------- customer summary

export interface CustomerRowRecord {
  customer_id: string;
  name: string;
  gstin: string | null;
  invoice_count: string;
  taxable: string;
  tax: string;
  total: string;
  returns_total: string;
  net_total: string;
}

export interface CustomerFilter extends RangeArgs {
  sort: 'netTotal' | 'name';
}

const CUSTOMER_CTE = `
  WITH per_customer AS (
    SELECT d.customer_id,
           (array_agg(d.customer_name ORDER BY d.date DESC, d.id))[1] AS name,
           (array_agg(d.customer_gstin ORDER BY d.date DESC, d.id))[1] AS gstin,
           COUNT(*) FILTER (WHERE d.doc_type = 'sales_invoice') AS invoice_count,
           COALESCE(SUM(d.taxable_total) FILTER (WHERE d.doc_type = 'sales_invoice'), 0) AS taxable,
           COALESCE(SUM(d.cgst_total + d.sgst_total + d.igst_total + d.cess_total) FILTER (WHERE d.doc_type = 'sales_invoice'), 0) AS tax,
           COALESCE(SUM(d.grand_total) FILTER (WHERE d.doc_type = 'sales_invoice'), 0) AS total,
           COALESCE(SUM(d.grand_total) FILTER (WHERE d.doc_type = 'credit_note'), 0) AS returns_total
      FROM sales_documents d
     WHERE d.company_id = $1 AND d.status = 'posted' AND d.doc_type IN ('sales_invoice', 'credit_note')
       AND d.date BETWEEN $2::date AND $3::date
     GROUP BY d.customer_id
  )`;

export async function listCustomers(client: PoolClient, f: CustomerFilter, paging: Paging): Promise<CustomerRowRecord[]> {
  const order = f.sort === 'name' ? 'name, customer_id' : '(total - returns_total) DESC, name, customer_id';
  const { rows } = await client.query<CustomerRowRecord>(
    `${CUSTOMER_CTE}
     SELECT customer_id, name, gstin, invoice_count::text, taxable::text, tax::text, total::text, returns_total::text,
            (total - returns_total)::text AS net_total
       FROM per_customer
      ORDER BY ${order}
      LIMIT $4 OFFSET $5`,
    [f.companyId, f.dateFrom, f.dateTo, paging.limit, paging.offset],
  );
  return rows;
}

export interface CustomerTotalsRecord {
  count: string;
  invoice_count: string;
  taxable: string;
  tax: string;
  total: string;
  returns_total: string;
  net_total: string;
}

export async function customerTotals(client: PoolClient, f: CustomerFilter): Promise<CustomerTotalsRecord> {
  const { rows } = await client.query<CustomerTotalsRecord>(
    `${CUSTOMER_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(invoice_count), 0)::text AS invoice_count, COALESCE(SUM(taxable), 0)::text AS taxable,
            COALESCE(SUM(tax), 0)::text AS tax, COALESCE(SUM(total), 0)::text AS total,
            COALESCE(SUM(returns_total), 0)::text AS returns_total, COALESCE(SUM(total - returns_total), 0)::text AS net_total
       FROM per_customer`,
    [f.companyId, f.dateFrom, f.dateTo],
  );
  return rows[0] ?? { count: ZERO, invoice_count: ZERO, taxable: ZERO, tax: ZERO, total: ZERO, returns_total: ZERO, net_total: ZERO };
}

/** T-2731: posted net totals (invoices less credit notes) of these customers only, for the customer comparison chart. */
export async function customerNetTotals(client: PoolClient, f: RangeArgs, customerIds: string[]): Promise<{ customer_id: string; net_total: string }[]> {
  const { rows } = await client.query<{ customer_id: string; net_total: string }>(
    `${CUSTOMER_CTE} SELECT customer_id, (total - returns_total)::text AS net_total FROM per_customer WHERE customer_id = ANY($4::uuid[])`,
    [f.companyId, f.dateFrom, f.dateTo, customerIds],
  );
  return rows;
}

/** T-2731: posted invoice value before GST per place of supply, largest first. */
export async function salesByPlaceOfSupply(client: PoolClient, f: RangeArgs): Promise<{ state_code: string; taxable: string }[]> {
  const { rows } = await client.query<{ state_code: string; taxable: string }>(
    `SELECT d.place_of_supply AS state_code, SUM(d.taxable_total)::text AS taxable
       FROM sales_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'sales_invoice' AND d.status = 'posted' AND d.date BETWEEN $2::date AND $3::date
      GROUP BY 1 ORDER BY SUM(d.taxable_total) DESC, 1`,
    [f.companyId, f.dateFrom, f.dateTo],
  );
  return rows;
}

// ------------------------------------------------------------ quotation register

export interface QuotationRowRecord {
  id: string;
  number: string | null;
  date: string;
  valid_until: string | null;
  customer_id: string;
  customer_name: string;
  total: string;
  outcome: 'open' | 'accepted' | 'declined';
  expired: boolean;
}

export interface QuotationFilter extends RangeArgs {
  customerId: string | undefined;
  outcome: 'open' | 'accepted' | 'declined' | undefined;
}

/** `outcome` null on an issued quotation means it is still open. "Today" is the Indian calendar date. */
const QUOTATION_WHERE = `d.company_id = $1 AND d.doc_type = 'quotation' AND d.status = 'issued'
        AND d.date BETWEEN $2::date AND $3::date
        AND ($4::uuid IS NULL OR d.customer_id = $4::uuid)
        AND ($5::text IS NULL OR COALESCE(d.quotation_outcome::text, 'open') = $5::text)`;

const quotationArgs = (f: QuotationFilter): unknown[] => [f.companyId, f.dateFrom, f.dateTo, f.customerId ?? null, f.outcome ?? null];

export async function listQuotations(client: PoolClient, f: QuotationFilter, paging: Paging): Promise<QuotationRowRecord[]> {
  const { rows } = await client.query<QuotationRowRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.valid_until::text AS valid_until, d.customer_id, d.customer_name,
            d.grand_total::text AS total, COALESCE(d.quotation_outcome::text, 'open') AS outcome,
            (COALESCE(d.quotation_outcome::text, 'open') = 'open' AND d.valid_until IS NOT NULL
              AND d.valid_until < (now() AT TIME ZONE 'Asia/Kolkata')::date) AS expired
       FROM sales_documents d
      WHERE ${QUOTATION_WHERE}
      ORDER BY d.date, d.series_seq, d.number, d.id
      LIMIT $6 OFFSET $7`,
    [...quotationArgs(f), paging.limit, paging.offset],
  );
  return rows;
}

export async function quotationTotals(client: PoolClient, f: QuotationFilter): Promise<{ count: string; total: string }> {
  const { rows } = await client.query<{ count: string; total: string }>(
    `SELECT COUNT(*)::text AS count, COALESCE(SUM(d.grand_total), 0)::text AS total FROM sales_documents d WHERE ${QUOTATION_WHERE}`,
    quotationArgs(f),
  );
  return rows[0] ?? { count: ZERO, total: ZERO };
}

export interface ConversionRecord {
  quotation_id: string;
  doc_type: 'proforma_invoice' | 'sales_order' | 'delivery_challan' | 'sales_invoice';
  id: string;
  number: string;
}

/** Numbered (issued or posted, or later voided) documents whose lines were converted from these quotations. */
export async function listConversions(client: PoolClient, companyId: string, quotationIds: string[]): Promise<ConversionRecord[]> {
  if (quotationIds.length === 0) return [];
  const { rows } = await client.query<ConversionRecord>(
    `SELECT DISTINCT l.source_document_id AS quotation_id, t.doc_type::text AS doc_type, t.id, t.number
       FROM sales_document_lines l
       JOIN sales_documents t ON t.company_id = l.company_id AND t.id = l.document_id
      WHERE l.company_id = $1 AND l.source_document_id = ANY($2::uuid[])
        AND t.status IN ('issued', 'posted') AND t.number IS NOT NULL
      ORDER BY t.number`,
    [companyId, quotationIds],
  );
  return rows;
}

// ------------------------------------------------------------ ageing bases (T-1710)

export const AGEING_PAGE = 5000;

export interface AgeingBaseRecord {
  id: string;
  number: string | null;
  date: string;
  due_date: string | null;
  party_id: string;
  party_name: string;
  status: string;
  total: string;
  adjustments: string;
}

/**
 * One keyset page (ordered by id) of POSTED invoices dated on or before `asOf`, with the sum of posted credit
 * notes linked to each and dated on or before `asOf` (T-1710 D1/D2).
 */
export async function listInvoicesForAgeing(
  client: PoolClient,
  companyId: string,
  asOf: string,
  partyIds: string[] | null,
  afterId: string | null,
): Promise<AgeingBaseRecord[]> {
  const { rows } = await client.query<AgeingBaseRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.customer_id AS party_id, d.customer_name AS party_name,
            d.status::text AS status, d.grand_total::text AS total,
            COALESCE((SELECT sum(c.grand_total) FROM sales_documents c
                       WHERE c.company_id = d.company_id AND c.original_invoice_id = d.id AND c.doc_type = 'credit_note'
                         AND c.status = 'posted' AND c.date <= $2::date), 0)::text AS adjustments
       FROM sales_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'sales_invoice' AND d.status = 'posted' AND d.date <= $2::date
        AND ($3::uuid[] IS NULL OR d.customer_id = ANY($3::uuid[])) AND ($4::uuid IS NULL OR d.id > $4::uuid)
      ORDER BY d.id
      LIMIT ${AGEING_PAGE}`,
    [companyId, asOf, partyIds, afterId],
  );
  return rows;
}

/** What each sales ledger took from each item: posted invoices less credit notes, before GST. */
export async function amountsByLedgerAndItem(client: PoolClient, f: { companyId: string; dateFrom: string; dateTo: string }): Promise<{ ledgerId: string; itemId: string | null; amount: string }[]> {
  const { rows } = await client.query<{ ledgerId: string; itemId: string | null; amount: string }>(
    `SELECT d.sales_ledger_id AS "ledgerId", l.item_id AS "itemId", sum(CASE WHEN d.doc_type = 'credit_note' THEN -l.taxable_amount ELSE l.taxable_amount END)::text AS amount
       FROM sales_documents d JOIN sales_document_lines l ON l.company_id = d.company_id AND l.document_id = d.id
      WHERE d.company_id = $1 AND d.status = 'posted' AND d.doc_type IN ('sales_invoice', 'credit_note') AND d.sales_ledger_id IS NOT NULL AND d.date BETWEEN $2::date AND $3::date
      GROUP BY 1, 2`,
    [f.companyId, f.dateFrom, f.dateTo],
  );
  return rows;
}

/** T-6703: posted credit notes against a bill, one row each, dated on or before `asOf`. */
export async function listCreditNoteEvents(client: PoolClient, companyId: string, asOf: string): Promise<{ targetId: string; date: string; amount: string }[]> {
  const { rows } = await client.query<{ target_id: string; d: string; amount: string }>(
    `SELECT original_invoice_id AS target_id, date::text AS d, grand_total::text AS amount
       FROM sales_documents
      WHERE company_id = $1 AND doc_type = 'credit_note' AND status = 'posted' AND original_invoice_id IS NOT NULL AND date <= $2::date`,
    [companyId, asOf],
  );
  return rows.map((r) => ({ targetId: r.target_id, date: r.d, amount: r.amount }));
}
