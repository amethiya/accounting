import { type PracticeGstStatusQuery, type PracticeGstStatusResponse } from '@books/shared';
import type { PoolClient } from 'pg';
import type { TenancyContext } from '../../common/context.js';
/**
 * T-1908 D7 (Q-GST-27 A) - the firm's monthly GST control sheet: whose GSTR-1 and GSTR-3B are pending for a period.
 * Read-only. Reach = actively engaged clients; a staff member without firm-wide reach sees only assigned clients (T-1101).
 */
export interface PracticeGstCtx {
    client: PoolClient;
    userId: string;
    firmId: string;
}
export declare function buildCtx(input: {
    client: PoolClient;
    userId: string;
    tenancy: TenancyContext;
}): PracticeGstCtx;
export declare function status(ctx: PracticeGstCtx, q: PracticeGstStatusQuery): Promise<PracticeGstStatusResponse>;
