import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/expenses/expenses.review-adapter.js';
import '../../modules/purchase/purchase.debit-notes.review.js';
import '../../modules/purchase/purchase.review-adapter.js';
import '../../modules/sales/sales.credit-notes.review.js';
import '../../modules/sales/sales.review-adapter.js';
export declare function seedGst(db: SeedDb, pool: Pool): Promise<{
    rules: number;
    uqc: number;
}>;
export declare function seedGstWorkingDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
export declare function seedGstInwardDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
