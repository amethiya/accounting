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
  /** Document id -> customer or supplier name, for a batch's history (who received it). */
  partyNames?: (client: PoolClient, companyId: string, ids: string[]) => Promise<Map<string, string>>;
}

const registry = new Map<string, StockSourceDef>();

export function registerStockSource(sourceType: string, def: StockSourceDef): void {
  const existing = registry.get(sourceType);
  if (existing && existing.ownerModule !== def.ownerModule) {
    throw new Error(`Stock source "${sourceType}" is already owned by "${existing.ownerModule}".`);
  }
  registry.set(sourceType, def);
}

export function getStockSource(sourceType: string): StockSourceDef | undefined {
  return registry.get(sourceType);
}

// The two document types M14 owns (T-1204 registers their number lookups).
registerStockSource('stock_transfer', { ownerModule: 'inventory' });
registerStockSource('stock_adjustment', { ownerModule: 'inventory' });
