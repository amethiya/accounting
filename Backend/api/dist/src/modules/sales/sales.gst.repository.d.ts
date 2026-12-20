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
export declare function listOutwardHeaders(client: PoolClient, companyId: string, from: string, to: string): Promise<OutwardHeaderRecord[]>;
export declare function listOutwardLines(client: PoolClient, companyId: string, documentIds: string[]): Promise<OutwardLineRecord[]>;
export declare function countUnposted(client: PoolClient, companyId: string, from: string, to: string): Promise<number>;
