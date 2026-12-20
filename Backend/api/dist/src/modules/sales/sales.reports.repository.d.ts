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
    total: string;
    status: 'posted' | 'voided';
    voucher_id: string | null;
}
export interface SalesRegisterFilter extends RangeArgs {
    customerId: string | undefined;
    includeVoided: boolean;
    groupBy: 'none' | 'month' | 'customer';
}
export declare function listSalesRegister(client: PoolClient, f: SalesRegisterFilter, paging: Paging): Promise<RegisterRowRecord[]>;
export interface RegisterTotalsRecord {
    count: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    round_off: string;
    total: string;
}
/** Row count counts every listed row; the sums count posted documents only (D1). */
export declare function salesRegisterTotals(client: PoolClient, f: SalesRegisterFilter): Promise<RegisterTotalsRecord>;
export interface GroupRecord extends Omit<RegisterTotalsRecord, 'count'> {
    key: string;
    label: string;
}
/** Subtotals per month or per customer over the whole filtered range (posted sums only). */
export declare function salesRegisterGroups(client: PoolClient, f: SalesRegisterFilter): Promise<GroupRecord[]>;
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
export declare function listReturns(client: PoolClient, f: ReturnsFilter, paging: Paging): Promise<ReturnRowRecord[]>;
export declare function returnsTotals(client: PoolClient, f: ReturnsFilter): Promise<Omit<RegisterTotalsRecord, 'round_off'>>;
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
export declare function listItems(client: PoolClient, f: ItemFilter, paging: Paging): Promise<ItemRowRecord[]>;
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
export declare function itemTotals(client: PoolClient, f: ItemFilter): Promise<ItemTotalsRecord>;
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
export declare function listCustomers(client: PoolClient, f: CustomerFilter, paging: Paging): Promise<CustomerRowRecord[]>;
export interface CustomerTotalsRecord {
    count: string;
    invoice_count: string;
    taxable: string;
    tax: string;
    total: string;
    returns_total: string;
    net_total: string;
}
export declare function customerTotals(client: PoolClient, f: CustomerFilter): Promise<CustomerTotalsRecord>;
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
export declare function listQuotations(client: PoolClient, f: QuotationFilter, paging: Paging): Promise<QuotationRowRecord[]>;
export declare function quotationTotals(client: PoolClient, f: QuotationFilter): Promise<{
    count: string;
    total: string;
}>;
export interface ConversionRecord {
    quotation_id: string;
    doc_type: 'sales_order' | 'delivery_challan' | 'sales_invoice';
    id: string;
    number: string;
}
/** Numbered (issued or posted, or later voided) documents whose lines were converted from these quotations. */
export declare function listConversions(client: PoolClient, companyId: string, quotationIds: string[]): Promise<ConversionRecord[]>;
export declare const AGEING_PAGE = 5000;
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
export declare function listInvoicesForAgeing(client: PoolClient, companyId: string, asOf: string, partyIds: string[] | null, afterId: string | null): Promise<AgeingBaseRecord[]>;
