import type { PoolClient } from 'pg';
/**
 * T-4205: SQL for the uploaded-file purge and the platform overview. Platform-scope sessions only
 * (the callers open one); nothing here takes a company from a client. No business logic.
 */
export type PurgeKind = 'statement' | 'receipt' | 'attachment';
export interface Candidate {
    id: string;
    companyId: string;
    storageKey: string;
    sizeBytes: number;
}
/** Due rows, locked so a concurrent run skips them (SKIP LOCKED). */
export declare function lockCandidates(client: PoolClient, kind: PurgeKind, days: number, limit: number): Promise<Candidate[]>;
export declare function stampPurged(client: PoolClient, kind: PurgeKind, id: string): Promise<void>;
export declare function countDue(client: PoolClient, kind: PurgeKind, days: number): Promise<number>;
export declare function tryAdvisoryLock(client: PoolClient, key: number): Promise<boolean>;
export declare function advisoryUnlock(client: PoolClient, key: number): Promise<void>;
export interface RunRow {
    id: string;
    startedAt: string;
    finishedAt: string | null;
    trigger: 'schedule' | 'startup';
    status: 'running' | 'ok' | 'failed';
    statementFiles: number;
    receiptFiles: number;
    attachmentFiles: number;
    bytesFreed: number;
    errors: number;
}
export declare function insertRun(client: PoolClient, trigger: RunRow['trigger']): Promise<string>;
export interface RunTotals {
    statementFiles: number;
    receiptFiles: number;
    attachmentFiles: number;
    bytesFreed: number;
    errors: number;
}
export declare function finishRun(client: PoolClient, id: string, status: 'ok' | 'failed', totals: RunTotals, errorSample: string | null): Promise<void>;
export declare function listRuns(client: PoolClient, limit: number): Promise<RunRow[]>;
