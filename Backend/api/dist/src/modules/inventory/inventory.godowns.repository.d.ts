import type { GodownView } from '@books/shared';
import type { PoolClient } from 'pg';
export interface ListGodownsFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'code';
    sortDir: 'asc' | 'desc';
}
export declare function listGodowns(client: PoolClient, f: ListGodownsFilter): Promise<{
    rows: GodownView[];
    total: number;
}>;
export declare function findGodown(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<GodownView | null>;
export declare function countGodowns(client: PoolClient, companyId: string, status: 'active' | 'all'): Promise<number>;
export declare function insertGodown(client: PoolClient, companyId: string, input: {
    name: string;
    code: string | null;
    address: string | null;
}, userId: string): Promise<GodownView>;
export declare function updateGodown(client: PoolClient, companyId: string, id: string, patch: {
    name?: string;
    code?: string | null;
    address?: string | null;
}, userId: string): Promise<GodownView>;
export declare function setGodownStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive', userId: string): Promise<GodownView>;
/** Moves the default flag in one statement pair inside the caller's transaction (the partial unique index holds between them). */
export declare function moveDefaultGodown(client: PoolClient, companyId: string, id: string, userId: string): Promise<GodownView>;
export interface GodownStockRow {
    godownId: string;
    godownName: string;
    itemId: string;
    itemName: string;
    unit: string;
    /** 4 dp, never zero; may be negative (Q-INV-05 A). */
    quantity: string;
}
/**
 * Quantity per (goods item, godown) at `asOf`, zero rows omitted. The item master's virtual
 * opening (T-1201 D7) belongs to the default godown and counts only when `includeOpening`.
 * One keyset-free page (`limit` null = all). Item names are read for ordering and display only.
 */
export declare function pageStockByGodown(client: PoolClient, q: {
    companyId: string;
    asOf: string;
    godownId: string | null;
    itemId: string | null;
    includeOpening: boolean;
    limit: number | null;
    offset: number;
}): Promise<{
    rows: GodownStockRow[];
    total: number;
}>;
/** Godown names for the ledger's rows, one query. */
export declare function godownNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>>;
