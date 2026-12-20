import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/purchase/purchase.review-adapter.js';
export declare function seedPurchaseDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
