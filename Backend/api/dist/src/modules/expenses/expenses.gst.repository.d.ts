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
export declare function listInwardHeaders(client: PoolClient, companyId: string, from: string, to: string): Promise<ExpenseInwardHeaderRecord[]>;
export declare function listInwardLines(client: PoolClient, companyId: string, expenseIds: string[]): Promise<ExpenseInwardLineRecord[]>;
