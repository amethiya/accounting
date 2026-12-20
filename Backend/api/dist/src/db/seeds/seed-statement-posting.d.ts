import type { Pool } from 'pg';
export declare function seedStatementPostingDemo(pool: Pool, companyId: string, userId: string): Promise<{
    txns: number;
} | null>;
/**
 * T-0804 — statement parties settled to a ledger: "Bank Charges" to the Bank
 * Charges expense ledger and "ATM Cash" to Cash, with four assigned, unposted
 * rows on the demo bank account (three debits, one credit). The Cash rows post
 * as contra. Needs `seedStatementPostingDemo` first (it creates the bank
 * account). Idempotent: skipped once its upload exists.
 */
export declare function seedStatementSettleDemo(pool: Pool, companyId: string, userId: string): Promise<{
    txns: number;
} | null>;
