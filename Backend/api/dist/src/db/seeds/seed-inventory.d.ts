import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/inventory/inventory.review-adapter.js';
export declare function seedInventoryDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
