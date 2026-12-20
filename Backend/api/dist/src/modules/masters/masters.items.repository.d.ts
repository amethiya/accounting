import type { PoolClient } from 'pg';
export interface ItemRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    code: string | null;
    itemType: 'goods' | 'service';
    unit: string;
    hsnCode: string | null;
    taxRateId: string | null;
    saleRate: string;
    purchaseRate: string;
    openingStock: string;
    openingStockRate: string;
    reorderLevel: string;
}
export interface ListItemsFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    itemType?: string;
    taxRateId?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'code' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listItems(client: PoolClient, filter: ListItemsFilter): Promise<{
    rows: ItemRow[];
    total: number;
}>;
export declare function findItemById(client: PoolClient, companyId: string, id: string): Promise<ItemRow | null>;
/** T-1203: every goods item (all statuses) of the company, optionally name/code-searched, in name order. */
export declare function listGoodsItems(client: PoolClient, companyId: string, search: string | null): Promise<ItemRow[]>;
/** Batched read for the stock module (T-1201): the given ids that exist in this company. */
export declare function findItemsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<ItemRow[]>;
export interface InsertItemInput {
    companyId: string;
    name: string;
    code: string | null;
    itemType: string;
    unit: string;
    hsnCode: string | null;
    taxRateId: string | null;
    saleRate: string;
    purchaseRate: string;
    openingStock: string;
    openingStockRate: string;
    reorderLevel: string;
}
export declare function insertItem(client: PoolClient, input: InsertItemInput): Promise<ItemRow>;
export interface UpdateItemInput {
    name?: string;
    code?: string | null;
    itemType?: string;
    unit?: string;
    hsnCode?: string | null;
    taxRateId?: string | null;
    saleRate?: string;
    purchaseRate?: string;
    openingStock?: string;
    openingStockRate?: string;
    reorderLevel?: string;
}
export declare function updateItem(client: PoolClient, companyId: string, id: string, patch: UpdateItemInput): Promise<ItemRow | null>;
export declare function updateItemStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<ItemRow | null>;
