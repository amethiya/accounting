import type { PoolClient } from 'pg';
/**
 * T-1201 D9: the stock-source registry (the T-0803 pattern). A movement's
 * `source_type` must be registered by the module that owns the document, so a
 * typo cannot write an orphan movement and the item ledger (T-1203 D6) can
 * resolve a row's document number without inventory knowing M5/M6 tables.
 */
export interface StockSourceDef {
    ownerModule: string;
    /**
     * Bulk label lookup for the item ledger: document id -> number, one query for
     * the whole page (no N+1). Optional; a source without one renders no number.
     */
    documentNumbers?: (client: PoolClient, companyId: string, ids: string[]) => Promise<Map<string, string>>;
}
export declare function registerStockSource(sourceType: string, def: StockSourceDef): void;
export declare function getStockSource(sourceType: string): StockSourceDef | undefined;
