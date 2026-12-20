import { type PracticeDashboardView } from '@books/shared';
import type { PoolClient } from 'pg';
import type { TenancyContext } from '../../common/context.js';
export declare function practiceDashboard(input: {
    client: PoolClient;
    userId: string;
    tenancy: TenancyContext;
    ip?: string;
    requestId?: string;
}): Promise<PracticeDashboardView>;
