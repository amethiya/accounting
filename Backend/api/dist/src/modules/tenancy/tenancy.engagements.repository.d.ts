import type { Engagement, AccessEntry, EngagementStatus } from '@books/shared';
import type { PoolClient } from 'pg';
export interface ListEngagementsFilter {
    /** Exactly one of firmId / companyId scopes the list. */
    firmId?: string;
    companyId?: string;
    status?: EngagementStatus | undefined;
    search?: string | undefined;
    /** Without firm-wide reach: only engagements this user is assigned to. */
    assignedToUserId?: string | undefined;
    sortColumn: string;
    sortDir: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export declare function listEngagements(client: PoolClient, filter: ListEngagementsFilter): Promise<{
    rows: Engagement[];
    total: number;
}>;
export declare function listAccessEntries(client: PoolClient, filter: ListEngagementsFilter): Promise<{
    rows: AccessEntry[];
    total: number;
}>;
export declare function findEngagement(client: PoolClient, engagementId: string, scope: {
    firmId?: string;
    companyId?: string;
}): Promise<Engagement | null>;
export declare function findAccessEntry(client: PoolClient, engagementId: string, scope: {
    companyId: string;
}): Promise<AccessEntry | null>;
export interface EngagementPair {
    id: string;
    status: EngagementStatus;
}
export declare function findEngagementByPair(client: PoolClient, firmId: string, companyId: string): Promise<EngagementPair | null>;
export declare function insertEngagement(client: PoolClient, input: {
    firmId: string;
    companyId: string;
    partnerId: string | null;
    createdBy: string | null;
}): Promise<string>;
/** Moves an engagement to `status`. Returns false when no row matched (RLS or id). */
export declare function setEngagementStatus(client: PoolClient, engagementId: string, status: EngagementStatus, changedBy: string | null): Promise<boolean>;
/** Q-TEN-02: `companies.ca_firm_id` names the managing firm. Caller sets a session that may write `companies`. */
export declare function setManagingFirm(client: PoolClient, companyId: string, firmId: string | null): Promise<void>;
/** Sets the managing firm only when the company has none. Returns whether it changed. */
export declare function setManagingFirmIfNone(client: PoolClient, companyId: string, firmId: string): Promise<boolean>;
/** Nulls the managing firm only if it is this firm. Returns whether it changed. */
export declare function clearManagingFirmIf(client: PoolClient, companyId: string, firmId: string): Promise<boolean>;
export declare function managingFirmIs(client: PoolClient, companyId: string): Promise<string | null>;
export declare function listStaffUserIds(client: PoolClient, engagementId: string): Promise<string[]>;
/** Replaces the staff set: removes users not listed, adds the new ones. Caller has validated membership. */
export declare function replaceStaff(client: PoolClient, engagement: {
    id: string;
    caFirmId: string;
    companyId: string;
}, userIds: string[], createdBy: string | null): Promise<void>;
/** Which of `userIds` hold a ca_firm role on `firmId`. */
export declare function firmMemberUserIds(client: PoolClient, firmId: string, userIds: string[]): Promise<Set<string>>;
