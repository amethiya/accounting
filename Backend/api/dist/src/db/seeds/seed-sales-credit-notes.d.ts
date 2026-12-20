import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/sales/sales.credit-notes.review.js';
export declare function seedSalesCreditNotesDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
