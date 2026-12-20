import type { PoolClient } from 'pg';
export interface TaxRateRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    rate: string;
    cessRate: string;
}
export interface ListTaxRatesFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'rate';
    sortDir: 'asc' | 'desc';
}
export declare function listTaxRates(client: PoolClient, filter: ListTaxRatesFilter): Promise<{
    rows: TaxRateRow[];
    total: number;
}>;
export declare function findTaxRateById(client: PoolClient, companyId: string, id: string): Promise<TaxRateRow | null>;
/** Batched read (T-1302): the given ids that exist in this company. */
export declare function findTaxRatesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<TaxRateRow[]>;
export interface InsertTaxRateInput {
    companyId: string;
    name: string;
    rate: string;
    cessRate: string;
    isSystem: boolean;
}
export declare function insertTaxRate(client: PoolClient, input: InsertTaxRateInput): Promise<TaxRateRow>;
export interface UpdateTaxRateInput {
    name?: string;
    rate?: string;
    cessRate?: string;
}
export declare function updateTaxRate(client: PoolClient, companyId: string, id: string, patch: UpdateTaxRateInput): Promise<TaxRateRow | null>;
export declare function updateTaxRateStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<TaxRateRow | null>;
/** Whether an active `items` row references this tax rate via `tax_rate_id` — used by the in-use check. */
export declare function isReferencedByActiveItem(client: PoolClient, companyId: string, taxRateId: string): Promise<boolean>;
/** Whether an active `hsn_codes` row references this tax rate via `default_tax_rate_id` — used by the in-use check. */
export declare function isReferencedByActiveHsnCode(client: PoolClient, companyId: string, taxRateId: string): Promise<boolean>;
