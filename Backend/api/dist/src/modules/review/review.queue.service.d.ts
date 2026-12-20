import { type FirmReviewSettingsView, type QueueClientsQuery, type QueueClientsResponse, type QueueListQuery, type QueueListResponse, type QueueSummaryQuery, type QueueSummaryView, type UpdateFirmReviewSettingsBody } from '@books/shared';
import type { PoolClient } from 'pg';
import type { TenancyContext } from '../../common/context.js';
/**
 * T-1101 — the practice review queue (M41). Runs at firm scope only: the firm
 * id comes from the tenancy context (the verified `X-Scope`), never from the
 * URL or body (D1). Two layers: RLS limits reads to items routed to this firm
 * on actively engaged clients; this service adds the staff rule (a caller
 * without firm-wide reach sees only the clients they are assigned to) and the
 * per-module `.view` filter (D2). Read-only except the firm SLA setting.
 * Actions on an item are NOT here: they go to the company-scope routes (D10).
 */
export interface QueueCtx {
    client: PoolClient;
    userId: string;
    firmId: string;
    permissions: ReadonlySet<string>;
    ip?: string;
    requestId?: string;
}
export declare function buildQueueCtx(input: {
    client: PoolClient;
    userId: string;
    tenancy: TenancyContext;
    ip?: string;
    requestId?: string;
}): Promise<QueueCtx>;
export declare function listQueue(ctx: QueueCtx, q: QueueListQuery): Promise<QueueListResponse>;
export declare function getSummary(ctx: QueueCtx, q: QueueSummaryQuery): Promise<QueueSummaryView>;
export type QueueAgeBucket = 'lt24h' | 'h24to72' | 'd3to7' | 'gt7d';
/**
 * T-2703 (Q-DASH-09) - submitted items by absolute age (< 24 h, 24-72 h, > 72 h-7 d, > 7 d), in total and per client, under the
 * same reach as `getSummary`. `lastSubmittedAt` is additive to the ticket's shape (feeds the dashboard's last-activity).
 */
export declare function queueAgeing(ctx: QueueCtx): Promise<{
    buckets: Record<QueueAgeBucket, number>;
    byClient: Array<{
        companyId: string;
        submitted: number;
        overSla: number;
        oldestSubmittedAt: string | null;
        lastSubmittedAt: string | null;
    }>;
}>;
export declare function listClients(ctx: QueueCtx, q: QueueClientsQuery): Promise<QueueClientsResponse>;
export declare function getSettings(ctx: QueueCtx): Promise<FirmReviewSettingsView>;
export declare function updateSettings(ctx: QueueCtx, body: UpdateFirmReviewSettingsBody): Promise<FirmReviewSettingsView>;
