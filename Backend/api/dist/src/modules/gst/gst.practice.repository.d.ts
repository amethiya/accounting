import type { PoolClient } from 'pg';
/**
 * SQL for the practice GST status board (T-1908 D7/D8). Read-only. Scoped to the verified firm and its actively engaged
 * clients on top of the RLS firm branch; the staff rule (assigned clients only) is applied here when the caller has no
 * firm-wide reach.
 */
export interface BoardScope {
    firmId: string;
    userId: string;
    staffOnly: boolean;
}
export interface BoardClient {
    companyId: string;
    name: string;
    gstin: string | null;
    stateCode: string | null;
    frequency: 'monthly' | 'quarterly';
    lastActivityAt: string | null;
}
export declare function listClients(client: PoolClient, s: BoardScope): Promise<BoardClient[]>;
export interface BoardPeriodRow {
    companyId: string;
    returnType: 'gstr1' | 'gstr3b';
    period: string;
    status: 'open' | 'prepared' | 'filed';
    filedOn: string | null;
}
export declare function listPeriods(client: PoolClient, companyIds: string[], periods: string[]): Promise<BoardPeriodRow[]>;
