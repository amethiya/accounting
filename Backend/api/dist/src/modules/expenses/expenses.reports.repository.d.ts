import type { PoolClient } from 'pg';
export interface RangeArgs {
    companyId: string;
    dateFrom: string;
    dateTo: string;
}
export interface Paging {
    limit: number;
    offset: number;
}
export interface ExpenseFilter extends RangeArgs {
    categoryId: string | undefined;
    paymentMode: 'paid' | 'payable' | undefined;
    supplierId: string | undefined;
    includeVoided: boolean;
    groupBy: 'none' | 'month' | 'category';
}
export interface ExpenseRowRecord {
    id: string;
    number: string | null;
    date: string;
    payment_mode: 'paid' | 'payable';
    supplier_id: string | null;
    vendor_name: string | null;
    vendor_gstin: string | null;
    vendor_bill_number: string | null;
    categories: string[];
    category_count: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    rcm_tax: string;
    itc: string;
    total: string;
    status: 'posted' | 'voided';
    voucher_id: string | null;
}
export declare function listExpenses(client: PoolClient, f: ExpenseFilter, maxCategories: number, paging: Paging): Promise<ExpenseRowRecord[]>;
export interface ExpenseTotalsRecord {
    count: string;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    rcm_tax: string;
    itc: string;
    total: string;
}
/** The row count counts every listed row; the sums count posted expenses only. */
export declare function expenseTotals(client: PoolClient, f: ExpenseFilter): Promise<ExpenseTotalsRecord>;
export interface ExpenseGroupRecord extends Omit<ExpenseTotalsRecord, 'count'> {
    key: string;
    label: string;
}
/**
 * `month` groups whole expenses. `category` groups LINES: every line of a matching expense adds to its own
 * category (a `categoryId` filter keeps only that category's lines), and posted lines only.
 */
export declare function expenseGroups(client: PoolClient, f: ExpenseFilter): Promise<ExpenseGroupRecord[]>;
export interface CategoryFilter extends RangeArgs {
    sort: 'total' | 'name';
}
export interface CategoryRowRecord {
    category_id: string;
    name: string;
    expense_count: string;
    taxable: string;
    tax: string;
    itc: string;
    total: string;
}
export declare function listCategories(client: PoolClient, f: CategoryFilter, paging: Paging): Promise<CategoryRowRecord[]>;
export interface CategoryTotalsRecord {
    count: string;
    expense_count: string;
    taxable: string;
    tax: string;
    itc: string;
    total: string;
}
/** `expense_count` here is the number of distinct posted expenses (not the sum of per-category counts). */
export declare function categoryTotals(client: PoolClient, f: CategoryFilter): Promise<CategoryTotalsRecord>;
export interface MonthlyCellRecord {
    category_id: string;
    month: string;
    total: string;
}
/** One row per (category, month) holding posted line totals, for the given categories. */
export declare function categoryMonthly(client: PoolClient, f: RangeArgs, categoryIds: string[]): Promise<MonthlyCellRecord[]>;
/** Posted line totals per month over every category (the totals row of the monthly columns). */
export declare function monthlyTotals(client: PoolClient, f: RangeArgs): Promise<{
    month: string;
    total: string;
}[]>;
/** Posted expenses in range whose round-off is not zero (the category summary leaves round-off out). */
export declare function roundOffCount(client: PoolClient, f: RangeArgs): Promise<number>;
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
}
/** One keyset page (ordered by id) of POSTED payable expenses (party set, `payment_mode = 'payable'`) dated on or before `asOf` (T-1710 D2). */
export declare function listPayablesForAgeing(client: PoolClient, companyId: string, asOf: string, partyIds: string[] | null, afterId: string | null): Promise<AgeingBaseRecord[]>;
