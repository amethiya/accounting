import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
import '../../modules/purchase/purchase.debit-notes.review.js';
export declare function seedPurchaseDebitNotesDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
