import type { PoolClient } from 'pg';
export interface HsnCodeRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    code: string;
    kind: 'hsn' | 'sac';
    description: string;
    defaultTaxRateId: string | null;
}
export interface ListHsnCodesFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    kind?: string;
    page: number;
    pageSize: number;
    sortColumn: 'code' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listHsnCodes(client: PoolClient, filter: ListHsnCodesFilter): Promise<{
    rows: HsnCodeRow[];
    total: number;
}>;
export declare function findHsnCodeById(client: PoolClient, companyId: string, id: string): Promise<HsnCodeRow | null>;
export interface InsertHsnCodeInput {
    companyId: string;
    code: string;
    kind: string;
    description: string;
    defaultTaxRateId: string | null;
}
export declare function insertHsnCode(client: PoolClient, input: InsertHsnCodeInput): Promise<HsnCodeRow>;
export interface UpdateHsnCodeInput {
    code?: string;
    kind?: string;
    description?: string;
    defaultTaxRateId?: string | null;
}
export declare function updateHsnCode(client: PoolClient, companyId: string, id: string, patch: UpdateHsnCodeInput): Promise<HsnCodeRow | null>;
export declare function updateHsnCodeStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<HsnCodeRow | null>;
