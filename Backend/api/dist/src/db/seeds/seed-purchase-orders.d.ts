import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/purchase/purchase.orders.review.js';
export declare function seedPurchaseOrdersDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
