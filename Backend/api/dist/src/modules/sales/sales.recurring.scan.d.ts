import type { Pool } from 'pg';
/**
 * T-1306 D4/D5: the scan the daily job runs. It opens a platform-scope session only to READ which
 * profiles are due (ids), then processes each profile in its own COMPANY-scoped transaction as the
 * profile's owner, so every write is under that company's row-level security. One profile failing
 * never stops the others. Nothing but ids and error codes is logged.
 */
export interface DueRef {
    id: string;
    companyId: string;
    ownerUserId: string;
}
export type ProfileOutcome = 'generated' | 'nothing_due' | 'skipped_feature_off' | 'paused_owner_no_access' | 'paused_generation_failed';
/** The profiles due today (Asia/Kolkata) across every company: ids only. */
export declare function listDue(pool: Pool): Promise<DueRef[]>;
/** D3/D4 for one profile, in one company-scoped transaction. Nothing is half-generated. */
export declare function processProfile(pool: Pool, ref: DueRef): Promise<ProfileOutcome>;
/** The whole scan. Returns counts per outcome; a profile that fails unexpectedly is counted and logged by id. */
export declare function runScan(pool: Pool): Promise<Record<ProfileOutcome | 'errored', number>>;
