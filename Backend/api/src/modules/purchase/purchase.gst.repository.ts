import type { PoolClient } from 'pg';

/**
 * T-1906 D1 - read-only SQL behind the GST inward source for purchase documents. Purchase owns its tables, so the SQL
 * lives here; the gst module reaches it only through `purchase.gst.service.ts`. Every query filters `company_id`
 * first. Dates and numerics are cast to text so the driver never turns them into `Date`/`number`.
 */

export interface InwardHeaderRecord {
  id: string;
  doc_type: 'purchase_bill' | 'debit_note';
  number: string | null;
  date: string;
  supplier_name: string;
  supplier_gstin: string | null;
  supplier_state_code: string;
  place_of_supply: string;
  tax_regime: 'intra' | 'inter';
  supplier_bill_number: string | null;
  supplier_bill_date: string | null;
  original_bill_id: string | null;
  original_supplier_bill_number: string | null;
}

export interface InwardLineRecord {
  document_id: string;
  line_no: number;
  taxable_amount: string;
  cgst_amount: string;
  sgst_amount: string;
  igst_amount: string;
  cess_amount: string;
  reverse_charge: boolean;
  itc_eligibility: 'eligible' | 'ineligible' | 'reversal';
  itc_amount: string;
  cost_tax_amount: string;
  tax_rate_id: string;
  tax_rate: string;
  cess_rate: string;
}

export async function listInwardHeaders(client: PoolClient, companyId: string, from: string, to: string): Promise<InwardHeaderRecord[]> {
  const { rows } = await client.query<InwardHeaderRecord>(
    `SELECT d.id, d.doc_type::text AS doc_type, d.number, d.date::text AS date, d.supplier_name, d.supplier_gstin,
            d.supplier_state_code::text AS supplier_state_code, d.place_of_supply::text AS place_of_supply,
            d.tax_regime::text AS tax_regime, d.supplier_bill_number, d.supplier_bill_date::text AS supplier_bill_date,
            d.original_bill_id, o.supplier_bill_number AS original_supplier_bill_number
       FROM purchase_documents d
       LEFT JOIN purchase_documents o ON o.id = d.original_bill_id AND o.company_id = d.company_id
      WHERE d.company_id = $1
        AND d.doc_type IN ('purchase_bill', 'debit_note')
        AND d.status = 'posted'
        AND d.date BETWEEN $2::date AND $3::date
      ORDER BY d.date, d.series_key, d.series_seq, d.number, d.id`,
    [companyId, from, to],
  );
  return rows;
}

export async function listInwardLines(client: PoolClient, companyId: string, documentIds: string[]): Promise<InwardLineRecord[]> {
  if (documentIds.length === 0) return [];
  const { rows } = await client.query<InwardLineRecord>(
    `SELECT l.document_id, l.line_no, l.taxable_amount::text AS taxable_amount, l.cgst_amount::text AS cgst_amount,
            l.sgst_amount::text AS sgst_amount, l.igst_amount::text AS igst_amount, l.cess_amount::text AS cess_amount,
            l.reverse_charge, l.itc_eligibility::text AS itc_eligibility, l.itc_amount::text AS itc_amount,
            l.cost_tax_amount::text AS cost_tax_amount, l.tax_rate_id, l.tax_rate::text AS tax_rate, l.cess_rate::text AS cess_rate
       FROM purchase_document_lines l
      WHERE l.company_id = $1 AND l.document_id = ANY($2::uuid[])
      ORDER BY l.document_id, l.line_no`,
    [companyId, documentIds],
  );
  return rows;
}
