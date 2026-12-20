import type { Pool } from 'pg';
export declare function seedAccountingDemo(pool: Pool, companyId: string, userId: string): Promise<{
    vouchers: number;
} | null>;
