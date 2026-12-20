import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/banking/banking.review-adapter.js';
export declare function seedBankingDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
