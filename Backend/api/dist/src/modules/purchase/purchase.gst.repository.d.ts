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
export declare function listInwardHeaders(client: PoolClient, companyId: string, from: string, to: string): Promise<InwardHeaderRecord[]>;
export declare function listInwardLines(client: PoolClient, companyId: string, documentIds: string[]): Promise<InwardLineRecord[]>;
