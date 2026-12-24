import type { PoolClient } from 'pg';

/**
 * T-1902 D1 - read-only SQL behind the GST outward source. Sales owns its tables, so the SQL lives here; the gst
 * module reaches it only through `sales.gst.service.ts`. Every query filters `company_id` first. Dates and numerics
 * are cast to text so the driver never turns them into `Date`/`number`.
 */

export interface OutwardHeaderRecord {
  id: string;
  doc_type: 'sales_invoice' | 'credit_note';
  status: 'posted' | 'voided';
  number: string | null;
  series_key: string | null;
  series_seq: string | null;
  date: string;
  customer_gstin: string | null;
  customer_name: string;
  customer_state_code: string;
  place_of_supply: string;
  supplier_state_code: string | null;
  tax_regime: 'intra' | 'inter';
  taxable_total: string;
  cgst_total: string;
  sgst_total: string;
  igst_total: string;
  cess_total: string;
  grand_total: string;
  credit_note_kind: 'return' | 'adjustment' | null;
  original_invoice_id: string | null;
  orig_number: string | null;
  orig_date: string | null;
  orig_grand_total: string | null;
  orig_customer_gstin: string | null;
  orig_place_of_supply: string | null;
  orig_tax_regime: 'intra' | 'inter' | null;
}

export interface OutwardLineRecord {
  document_id: string;
  line_no: number;
  item_id: string;
  item_name: string;
  item_type: 'goods' | 'service';
  hsn_code: string | null;
  unit: string;
  quantity: string | null;
  taxable_amount: string;
  tax_rate_id: string;
  tax_rate: string;
  cess_rate: string;
  cgst_amount: string;
  sgst_amount: string;
  igst_amount: string;
  cess_amount: string;
}

export async function listOutwardHeaders(client: PoolClient, companyId: string, from: string, to: string): Promise<OutwardHeaderRecord[]> {
  const { rows } = await client.query<OutwardHeaderRecord>(
    `SELECT d.id, d.doc_type::text AS doc_type, d.status::text AS status, d.number, d.series_key, d.series_seq::text AS series_seq,
            d.date::text AS date, d.customer_gstin, d.customer_name, d.customer_state_code::text AS customer_state_code,
            d.place_of_supply::text AS place_of_supply, d.supplier_state_code::text AS supplier_state_code,
            d.tax_regime::text AS tax_regime, d.taxable_total::text AS taxable_total, d.cgst_total::text AS cgst_total,
            d.sgst_total::text AS sgst_total, d.igst_total::text AS igst_total, d.cess_total::text AS cess_total,
            d.grand_total::text AS grand_total, d.credit_note_kind::text AS credit_note_kind, d.original_invoice_id,
            o.number AS orig_number, o.date::text AS orig_date, o.grand_total::text AS orig_grand_total,
            o.customer_gstin AS orig_customer_gstin, o.place_of_supply::text AS orig_place_of_supply,
            o.tax_regime::text AS orig_tax_regime
       FROM sales_documents d
       LEFT JOIN sales_documents o ON o.id = d.original_invoice_id AND o.company_id = d.company_id
      WHERE d.company_id = $1
        AND d.doc_type IN ('sales_invoice', 'credit_note')
        AND d.status IN ('posted', 'voided')
        AND NOT d.withdrawn
        AND d.date BETWEEN $2::date AND $3::date
      ORDER BY d.date, d.series_key, d.series_seq, d.number, d.id`,
    [companyId, from, to],
  );
  return rows;
}

export async function listOutwardLines(client: PoolClient, companyId: string, documentIds: string[]): Promise<OutwardLineRecord[]> {
  if (documentIds.length === 0) return [];
  const { rows } = await client.query<OutwardLineRecord>(
    `SELECT l.document_id, l.line_no, l.item_id, l.item_name, l.item_type::text AS item_type, l.hsn_code, l.unit,
            l.quantity::text AS quantity, l.taxable_amount::text AS taxable_amount, l.tax_rate_id, l.tax_rate::text AS tax_rate,
            l.cess_rate::text AS cess_rate, l.cgst_amount::text AS cgst_amount, l.sgst_amount::text AS sgst_amount,
            l.igst_amount::text AS igst_amount, l.cess_amount::text AS cess_amount
       FROM sales_document_lines l
      WHERE l.company_id = $1 AND l.document_id = ANY($2::uuid[])
      ORDER BY l.document_id, l.line_no`,
    [companyId, documentIds],
  );
  return rows;
}

export async function countUnposted(client: PoolClient, companyId: string, from: string, to: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM sales_documents
      WHERE company_id = $1 AND doc_type IN ('sales_invoice', 'credit_note') AND status IN ('draft', 'issued')
        AND date BETWEEN $2::date AND $3::date`,
    [companyId, from, to],
  );
  return Number(rows[0]?.n ?? 0);
}
