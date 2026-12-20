import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/banking/banking.review-adapter.js';
import '../../modules/purchase/purchase.debit-notes.review.js';
import '../../modules/purchase/purchase.orders.review.js';
import '../../modules/purchase/purchase.review-adapter.js';
import '../../modules/sales/sales.review-adapter.js';
export declare function seedFollowupsDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
