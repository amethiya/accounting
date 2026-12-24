import type { PoolClient } from 'pg';

/**
 * T-1906 D1 - read-only SQL behind the GST inward source for expenses. Expenses own their tables, so the SQL lives
 * here; the gst module reaches it only through `expenses.gst.service.ts`. Every query filters `company_id` first.
 */

export interface ExpenseInwardHeaderRecord {
  id: string;
  number: string | null;
  date: string;
  vendor_name: string;
  vendor_gstin: string | null;
  vendor_state_code: string;
  place_of_supply: string;
  tax_regime: 'intra' | 'inter';
  vendor_bill_number: string | null;
  vendor_bill_date: string | null;
}

export interface ExpenseInwardLineRecord {
  expense_id: string;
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
  tax_rate_id: string | null;
  tax_rate: string;
  cess_rate: string;
}

export async function listInwardHeaders(client: PoolClient, companyId: string, from: string, to: string): Promise<ExpenseInwardHeaderRecord[]> {
  const { rows } = await client.query<ExpenseInwardHeaderRecord>(
    `SELECT e.id, e.number, e.date::text AS date, COALESCE(e.vendor_snapshot_name, e.vendor_name, '') AS vendor_name,
            COALESCE(NULLIF(e.vendor_snapshot_gstin, ''), NULLIF(e.vendor_gstin, '')) AS vendor_gstin,
            e.vendor_state_code::text AS vendor_state_code, e.place_of_supply::text AS place_of_supply,
            e.tax_regime::text AS tax_regime, e.vendor_bill_number, e.vendor_bill_date::text AS vendor_bill_date
       FROM expenses e
      WHERE e.company_id = $1 AND e.status = 'posted' AND e.date BETWEEN $2::date AND $3::date
      ORDER BY e.date, e.series_key, e.series_seq, e.number, e.id`,
    [companyId, from, to],
  );
  return rows;
}

export async function listInwardLines(client: PoolClient, companyId: string, expenseIds: string[]): Promise<ExpenseInwardLineRecord[]> {
  if (expenseIds.length === 0) return [];
  const { rows } = await client.query<ExpenseInwardLineRecord>(
    `SELECT l.expense_id, l.line_no, l.taxable_amount::text AS taxable_amount, l.cgst_amount::text AS cgst_amount,
            l.sgst_amount::text AS sgst_amount, l.igst_amount::text AS igst_amount, l.cess_amount::text AS cess_amount,
            l.reverse_charge, l.itc_eligibility::text AS itc_eligibility, l.itc_amount::text AS itc_amount,
            l.cost_tax_amount::text AS cost_tax_amount, l.tax_rate_id, l.tax_rate::text AS tax_rate, l.cess_rate::text AS cess_rate
       FROM expense_lines l
      WHERE l.company_id = $1 AND l.expense_id = ANY($2::uuid[])
      ORDER BY l.expense_id, l.line_no`,
    [companyId, expenseIds],
  );
  return rows;
}
