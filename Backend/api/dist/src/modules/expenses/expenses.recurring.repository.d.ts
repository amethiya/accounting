import type { ExpenseRecurringListQuery, RecurringPauseReason, RecurringStatus, RecurringUnit } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1506: data access for `expense_recurring_profiles`. Queries only; the rules are in the service.
 * Every query names the company (RLS is the second line, not the first). No DELETE exists for the
 * table (REVOKE DELETE, T-1301): a profile ends instead.
 */
export interface ProfileRow {
    id: string;
    name: string;
    status: RecurringStatus;
    pausedReason: RecurringPauseReason | null;
    partyId: string | null;
    partyName: string | null;
    template: unknown;
    intervalUnit: RecurringUnit;
    intervalCount: number;
    dayOfMonth: number | null;
    startDate: string;
    endDate: string | null;
    maxOccurrences: number | null;
    nextRunDate: string | null;
    generatedCount: number;
    ownerUserId: string;
    ownerName: string;
    lastRunAt: string | null;
    lastErrorCode: string | null;
    lastErrorAt: string | null;
    version: number;
    createdAt: string;
}
export declare function findProfile(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<ProfileRow | null>;
export declare function listProfiles(client: PoolClient, companyId: string, q: ExpenseRecurringListQuery): Promise<{
    rows: ProfileRow[];
    total: number;
}>;
export interface ProfileWrite {
    name: string;
    partyId: string | null;
    template: unknown;
    intervalUnit: RecurringUnit;
    intervalCount: number;
    dayOfMonth: number | null;
    startDate: string;
    endDate: string | null;
    maxOccurrences: number | null;
    nextRunDate: string | null;
}
export declare function insertProfile(client: PoolClient, companyId: string, w: ProfileWrite, userId: string): Promise<string>;
/** A configuration edit: bumps the version, reassigns the owner to the editor (D4) and clears nothing else. */
export declare function updateProfile(client: PoolClient, companyId: string, id: string, w: ProfileWrite, userId: string): Promise<void>;
/** Lifecycle writes. `status` and `paused_reason` always move together (the table CHECKs it). */
export declare function setState(client: PoolClient, companyId: string, id: string, s: {
    status: RecurringStatus;
    pausedReason: RecurringPauseReason | null;
    nextRunDate: string | null;
    lastErrorCode?: string | null;
    clearError?: boolean;
}, userId: string, bumpVersion: boolean): Promise<void>;
/** Progress after a generation run: not a configuration change, so the version stays. */
export declare function recordRun(client: PoolClient, companyId: string, id: string, r: {
    nextRunDate: string | null;
    generatedCount: number;
    ended: boolean;
}): Promise<void>;
/** The expense already generated for this occurrence, if any (the unique index is the backstop). */
export declare function findDraftForOccurrence(client: PoolClient, companyId: string, profileId: string, occurrence: string): Promise<string | null>;
/** Scan read (platform scope): active profiles due on or before `today`, with the ids the per-profile run needs. */
export declare function listDue(client: PoolClient, today: string): Promise<Array<{
    id: string;
    companyId: string;
    ownerUserId: string;
}>>;
/** Seed lookup by name, within the company. */
export declare function findIdByName(client: PoolClient, companyId: string, name: string): Promise<string | null>;
/** Category names for the profile view (by id, within the company). */
export declare function categoryNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>>;
