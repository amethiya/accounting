import type { Pool } from 'pg';
import { type SeedDb } from './seed-demo.js';
export declare function seedExpensesRecurringDemo(db: SeedDb, pool: Pool): Promise<{
    documents: number;
}>;
