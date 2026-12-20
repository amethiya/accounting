import type { InventoryDocStatus, InventoryDocType, StockAdjustmentReason, StockDirection } from '@books/shared';
import type { PoolClient } from 'pg';
export interface HeaderRow {
    id: string;
    type: InventoryDocType;
    status: InventoryDocStatus;
    version: number;
    number: string | null;
    date: string;
    narration: string | null;
    fromGodownId: string | null;
    toGodownId: string | null;
    createdBy: string;
    createdAt: string;
    postedAt: string | null;
    voidReason: string | null;
}
export declare function findHeader(client: PoolClient, companyId: string, type: InventoryDocType, id: string, forUpdate?: boolean): Promise<HeaderRow | null>;
export interface TransferLineRow {
    id: string;
    lineNo: number;
    itemId: string;
    quantity: string;
    narration: string | null;
}
export interface AdjustmentLineRow {
    id: string;
    lineNo: number;
    itemId: string;
    godownId: string;
    direction: StockDirection;
    quantity: string;
    unitCost: string | null;
    reason: StockAdjustmentReason;
    narration: string | null;
}
export declare function listTransferLines(client: PoolClient, companyId: string, transferId: string): Promise<TransferLineRow[]>;
export declare function listAdjustmentLines(client: PoolClient, companyId: string, adjustmentId: string): Promise<AdjustmentLineRow[]>;
export interface NewTransferLine {
    itemId: string;
    quantity: string;
    narration: string | null;
}
export interface NewAdjustmentLine {
    itemId: string;
    godownId: string;
    direction: StockDirection;
    quantity: string;
    unitCost: string | null;
    reason: StockAdjustmentReason;
    narration: string | null;
}
/** A draft's lines are replaced wholesale (T-1204 D8); the line guard allows it only while the header is a draft. */
export declare function deleteLines(client: PoolClient, companyId: string, type: InventoryDocType, id: string): Promise<void>;
export declare function insertTransferLines(client: PoolClient, companyId: string, transferId: string, lines: NewTransferLine[]): Promise<void>;
export declare function insertAdjustmentLines(client: PoolClient, companyId: string, adjustmentId: string, lines: NewAdjustmentLine[]): Promise<void>;
export declare function insertTransferHeader(client: PoolClient, companyId: string, h: {
    date: string;
    fromGodownId: string;
    toGodownId: string;
    narration: string | null;
    createdBy: string;
}): Promise<string>;
export declare function insertAdjustmentHeader(client: PoolClient, companyId: string, h: {
    date: string;
    narration: string | null;
    createdBy: string;
}): Promise<string>;
/** Draft edit: new header fields, version + 1. The caller has locked the row and checked the version. */
export declare function updateDraftHeader(client: PoolClient, companyId: string, type: InventoryDocType, id: string, h: {
    date: string;
    narration: string | null;
    fromGodownId?: string;
    toGodownId?: string;
    updatedBy: string;
}): Promise<void>;
export declare function markPosted(client: PoolClient, companyId: string, type: InventoryDocType, id: string, p: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    postedBy: string;
    approvedBy: string;
}): Promise<void>;
export declare function markDiscarded(client: PoolClient, companyId: string, type: InventoryDocType, id: string, by: string): Promise<void>;
export declare function markVoided(client: PoolClient, companyId: string, type: InventoryDocType, id: string, by: string, reason: string): Promise<void>;
export interface ListFilter {
    status?: InventoryDocStatus | undefined;
    from?: string | undefined;
    to?: string | undefined;
    godownId?: string | undefined;
    itemId?: string | undefined;
    search?: string | undefined;
    sort: 'date' | 'number';
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export interface ListedHeader extends HeaderRow {
    lineCount: number;
}
export declare function listHeaders(client: PoolClient, companyId: string, type: InventoryDocType, f: ListFilter): Promise<{
    rows: ListedHeader[];
    total: number;
}>;
export declare function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
export declare function today(client: PoolClient): Promise<string>;
/** Document id -> number for the item ledger's label lookup (T-1203 D6): one query per page. */
export declare function documentNumbers(client: PoolClient, companyId: string, type: InventoryDocType, ids: string[]): Promise<Map<string, string>>;
