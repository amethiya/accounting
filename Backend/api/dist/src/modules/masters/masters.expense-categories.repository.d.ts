import type { PoolClient } from 'pg';
export interface ExpenseCategoryRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    ledgerId: string | null;
}
export interface ListExpenseCategoriesFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listExpenseCategories(client: PoolClient, filter: ListExpenseCategoriesFilter): Promise<{
    rows: ExpenseCategoryRow[];
    total: number;
}>;
export declare function findExpenseCategoryById(client: PoolClient, companyId: string, id: string): Promise<ExpenseCategoryRow | null>;
export interface InsertExpenseCategoryInput {
    companyId: string;
    name: string;
    ledgerId: string | null;
    isSystem: boolean;
}
export declare function insertExpenseCategory(client: PoolClient, input: InsertExpenseCategoryInput): Promise<ExpenseCategoryRow>;
export interface UpdateExpenseCategoryInput {
    name?: string;
    ledgerId?: string | null;
}
export declare function updateExpenseCategory(client: PoolClient, companyId: string, id: string, patch: UpdateExpenseCategoryInput): Promise<ExpenseCategoryRow | null>;
export declare function updateExpenseCategoryStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<ExpenseCategoryRow | null>;
/** T-1503: categories by id (any status), for a module that snapshots them. Read-only. */
export declare function findExpenseCategoriesByIds(client: PoolClient, companyId: string, ids: string[]): Promise<ExpenseCategoryRow[]>;
/** T-1503: every active category of the company (capped), by name. Read-only. */
export declare function listActiveExpenseCategories(client: PoolClient, companyId: string, cap: number): Promise<ExpenseCategoryRow[]>;
