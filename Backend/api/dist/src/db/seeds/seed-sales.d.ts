import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/sales/sales.review-adapter.js';
export declare function seedSalesDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
