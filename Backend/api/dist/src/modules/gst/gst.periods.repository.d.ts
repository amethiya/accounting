import type { PoolClient } from 'pg';
/**
 * SQL for the return period tables (T-1908). Every statement carries an explicit `company_id` (HANDOFF section 9.8) on top
 * of forced RLS. No business logic. The snapshot is only read when asked for (it can be large).
 */
export interface PeriodRow {
    id: string;
    returnType: 'gstr1' | 'gstr3b';
    period: string;
    status: 'open' | 'prepared' | 'filed';
    hasSnapshot: boolean;
    preparedAt: string | null;
    preparedBy: {
        id: string;
        name: string;
    } | null;
    filedAt: string | null;
    filedBy: {
        id: string;
        name: string;
    } | null;
    filedOn: string | null;
    arn: string | null;
    note: string | null;
    setoffVoucherId: string | null;
    paymentVoucherId: string | null;
    version: number;
    updatedAt: string;
}
export declare function find(client: PoolClient, companyId: string, returnType: string, period: string, forUpdate?: boolean): Promise<PeriodRow | null>;
export declare function listForPeriods(client: PoolClient, companyId: string, periods: string[]): Promise<PeriodRow[]>;
export declare function readSnapshot(client: PoolClient, companyId: string, id: string): Promise<unknown>;
export interface PeriodWrite {
    status: PeriodRow['status'];
    snapshot: unknown | null;
    snapshotHash: string | null;
    preparedAt: Date | null;
    preparedBy: string | null;
    filedAt: Date | null;
    filedBy: string | null;
    filedOn: string | null;
    arn: string | null;
    note: string | null;
}
/** Returns the new row id, or null when a concurrent first transition already created the row (unique conflict). */
export declare function insert(client: PoolClient, companyId: string, returnType: string, period: string, w: PeriodWrite): Promise<string | null>;
export declare function update(client: PoolClient, companyId: string, id: string, w: PeriodWrite): Promise<void>;
/** Keep the stored snapshot untouched (reopen keeps the filed snapshot as the baseline for drift). */
export declare function updateKeepSnapshot(client: PoolClient, companyId: string, id: string, w: Omit<PeriodWrite, 'snapshot' | 'snapshotHash'>): Promise<void>;
export declare function insertEvent(client: PoolClient, companyId: string, periodId: string, e: {
    action: 'prepared' | 'unprepared' | 'filed' | 'reopened';
    snapshotHash: string | null;
    snapshot: unknown | null;
    reason: string | null;
    actorId: string;
}): Promise<void>;
/** T-1909: remember the draft (or posted) set-off / payment voucher of a period. Bumps the version like every other write. */
export declare function setVoucherRef(client: PoolClient, companyId: string, id: string, kind: 'setoff' | 'payment', voucherId: string): Promise<void>;
