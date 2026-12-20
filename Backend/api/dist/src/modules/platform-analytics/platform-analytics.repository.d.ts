import type { PoolClient } from 'pg';
export declare function partnerCounts(client: PoolClient): Promise<{
    total: number;
    active: number;
}>;
export declare function caFirmCounts(client: PoolClient, partnerId: string | null): Promise<{
    total: number;
    active: number;
}>;
export declare function companyCounts(client: PoolClient, partnerId: string | null): Promise<{
    total: number;
    active: number;
    suspended: number;
    closed: number;
    withFirm: number;
}>;
export declare function userCounts(client: PoolClient, partnerId: string | null): Promise<{
    total: number;
    active: number;
    invited: number;
    suspendedOrDisabled: number;
    signedInLast30d: number;
}>;
export declare function topPartners(client: PoolClient, limit: number): Promise<{
    id: string;
    name: string;
    companies: number;
    caFirms: number;
    users: number;
}[]>;
export interface Buckets {
    labels: string[];
    /** First bucket start as an instant; rows before it are outside the window. */
    start: Date;
}
export type Granularity = 'day' | 'month';
/** Bucket labels, oldest first, ending with the current day/month in Asia/Kolkata. */
export declare function buckets(client: PoolClient, granularity: Granularity, count: number): Promise<Buckets>;
export type SeriesKind = 'newCompanies' | 'newCaFirms' | 'newUsers' | 'signIns' | 'activeUsers' | 'events';
/** Sparse `label -> count` for one series; the service zero-fills. */
export declare function series(client: PoolClient, kind: SeriesKind, granularity: Granularity, start: Date, partnerId: string | null): Promise<Map<string, number>>;
