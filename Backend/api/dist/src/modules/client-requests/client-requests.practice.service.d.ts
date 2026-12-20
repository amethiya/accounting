import type { PracticeClientRequestClientsResponse, PracticeClientRequestListQuery, PracticeClientRequestListResponse, PracticeClientRequestSummaryView } from '@books/shared';
import type { PoolClient } from 'pg';
import type { TenancyContext } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * T-1803 - the firm's cross-client request list, summary and client facet. Read-only (D3): replying or resolving
 * goes through the company routes. Visibility = RLS firm branch + staff rule (no firm-wide reach means assigned
 * clients only) + the link filter on the firm assignment's module `.view` keys (D2). Fail-closed on `tasks.view`.
 */
export interface PracticeCtx {
    client: PoolClient;
    userId: string;
    firmId: string;
    permissions: ReadonlySet<PermissionKey>;
}
export declare function buildCtx(input: {
    client: PoolClient;
    userId: string;
    tenancy: TenancyContext;
}): Promise<PracticeCtx>;
export declare function list(ctx: PracticeCtx, q: PracticeClientRequestListQuery): Promise<PracticeClientRequestListResponse>;
export declare function summary(ctx: PracticeCtx): Promise<PracticeClientRequestSummaryView>;
export declare function clients(ctx: PracticeCtx): Promise<PracticeClientRequestClientsResponse>;
