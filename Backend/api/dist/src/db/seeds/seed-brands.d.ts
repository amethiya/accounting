import type { Pool } from 'pg';
export declare function seedBrands(pool: Pool): Promise<{
    brands: number;
}>;
