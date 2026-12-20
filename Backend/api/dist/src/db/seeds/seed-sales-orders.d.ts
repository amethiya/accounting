import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/sales/sales.orders.review.js';
export declare function seedSalesOrdersDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
