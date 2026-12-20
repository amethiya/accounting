import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/accounting/accounting.review-adapter.js';
export declare function seedReviewDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
