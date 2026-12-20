import type { PoolClient } from 'pg';
/**
 * T-1707 - read-only SQL behind the purchase registers. Purchase owns its tables, so the SQL lives here; the
 * reports module reaches it only through `purchase.reports.service.ts`. Every query filters `company_id` first
 * and every total is a SQL `SUM` over NUMERIC (never a JS float). Dates and numerics are cast to text so the
 * driver never turns them into `Date`/`number`.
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
export interface BillRowRecord {
    id: string;
    number: string | null;
    date: string;
    supplier_id: string;
    supplier_name: string;
    supplier_gstin: string | null;
    supplier_bill_number: string | null;
    supplier_bill_date: string | null;
    tax_regime: 'intra' | 'inter';
    reverse_charge: boolean;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    rcm_tax: string;
    itc: string;
    cost_tax: string;
    round_off: string;
    total: string;
    status: 'posted' | 'voided';
    voucher_id: string | null;
}
export interface BillFilter extends RangeArgs {
    supplierId: string | undefined;
    includeVoided: boolean;
    groupBy: 'none' | 'month' | 'supplier';
}
export declare function listBills(client: PoolClient, f: BillFilter, paging: Paging): Promise<BillRowRecord[]>;
export interface BillTotalsRecord {
    count: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    rcm_tax: string;
    itc: string;
    cost_tax: string;
    round_off: string;
    total: string;
}
/** The row count counts every listed row; the sums count posted documents only. */
export declare function billTotals(client: PoolClient, f: BillFilter): Promise<BillTotalsRecord>;
export interface BillGroupRecord extends Omit<BillTotalsRecord, 'count'> {
    key: string;
    label: string;
}
/** Subtotals per month or per supplier over the whole filtered range (posted sums only). */
export declare function billGroups(client: PoolClient, f: BillFilter): Promise<BillGroupRecord[]>;
export interface DebitNoteRowRecord {
    id: string;
    number: string | null;
    date: string;
    supplier_id: string;
    supplier_name: string;
    supplier_gstin: string | null;
    kind: 'return' | 'adjustment' | null;
    original_bill_id: string | null;
    original_bill_number: string | null;
    reason: string | null;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    itc_reversed: string;
    total: string;
    status: 'posted' | 'voided';
}
export interface DebitNoteFilter extends RangeArgs {
    supplierId: string | undefined;
    kind: 'return' | 'adjustment' | undefined;
    includeVoided: boolean;
}
export declare function listDebitNotes(client: PoolClient, f: DebitNoteFilter, paging: Paging): Promise<DebitNoteRowRecord[]>;
export interface DebitNoteTotalsRecord {
    count: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    itc_reversed: string;
    total: string;
}
export declare function debitNoteTotals(client: PoolClient, f: DebitNoteFilter): Promise<DebitNoteTotalsRecord>;
export interface ItemRowRecord {
    item_id: string;
    item_name: string;
    hsn_code: string | null;
    unit: string;
    purchase_qty: string;
    purchase_taxable: string;
    return_qty: string;
    return_taxable: string;
    net_qty: string;
    net_taxable: string;
    tax: string;
    bill_count: string;
}
export interface ItemFilter extends RangeArgs {
    supplierId: string | undefined;
    sort: 'netTaxable' | 'name';
}
export declare function listItems(client: PoolClient, f: ItemFilter, paging: Paging): Promise<ItemRowRecord[]>;
export interface ItemTotalsRecord {
    count: string;
    purchase_qty: string;
    purchase_taxable: string;
    return_qty: string;
    return_taxable: string;
    net_qty: string;
    net_taxable: string;
    tax: string;
}
export declare function itemTotals(client: PoolClient, f: ItemFilter): Promise<ItemTotalsRecord>;
export interface SupplierRowRecord {
    supplier_id: string;
    name: string;
    gstin: string | null;
    bill_count: string;
    taxable: string;
    tax: string;
    itc: string;
    total: string;
    returns_total: string;
    net_total: string;
}
export interface SupplierFilter extends RangeArgs {
    sort: 'netTotal' | 'name';
}
export declare function listSuppliers(client: PoolClient, f: SupplierFilter, paging: Paging): Promise<SupplierRowRecord[]>;
export interface SupplierTotalsRecord {
    count: string;
    bill_count: string;
    taxable: string;
    tax: string;
    itc: string;
    total: string;
    returns_total: string;
    net_total: string;
}
export declare function supplierTotals(client: PoolClient, f: SupplierFilter): Promise<SupplierTotalsRecord>;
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
/** One keyset page (ordered by id) of POSTED bills dated on or before `asOf`, with posted debit notes dated on or before it (T-1710 D1/D2). */
export declare function listBillsForAgeing(client: PoolClient, companyId: string, asOf: string, partyIds: string[] | null, afterId: string | null): Promise<AgeingBaseRecord[]>;
