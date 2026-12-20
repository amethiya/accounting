import type { FollowUpStatus, OutstandingSide } from '@books/shared';
import type { PoolClient } from 'pg';
/** `payment_follow_ups` SQL (T-1712 D8). Every statement carries an explicit company on top of forced RLS. */
export interface FollowUpRow {
    id: string;
    companyId: string;
    partyId: string;
    side: OutstandingSide;
    dueOn: string;
    note: string;
    assignedTo: string;
    status: FollowUpStatus;
    closedAt: Date | null;
    closedBy: string | null;
    version: number;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
}
export declare function insert(client: PoolClient, input: {
    companyId: string;
    partyId: string;
    side: OutstandingSide;
    dueOn: string;
    note: string;
    assignedTo: string;
    createdBy: string;
}): Promise<FollowUpRow>;
/** A follow-up of this side (an id used on the other side's route is simply absent). `lock` takes FOR UPDATE. */
export declare function findOnSide(client: PoolClient, companyId: string, side: OutstandingSide, id: string, lock?: boolean): Promise<FollowUpRow | null>;
export declare function update(client: PoolClient, companyId: string, id: string, expectedVersion: number, patch: {
    dueOn?: string | undefined;
    note?: string | undefined;
    assignedTo?: string | undefined;
}): Promise<FollowUpRow | null>;
export declare function close(client: PoolClient, companyId: string, id: string, expectedVersion: number, outcome: 'done' | 'cancelled', userId: string): Promise<FollowUpRow | null>;
export interface FollowUpFilter {
    /** Sides the caller may see (never empty). */
    sides: OutstandingSide[];
    status: FollowUpStatus;
    assignedTo?: string | undefined;
    dueBy?: string | undefined;
    partyId?: string | undefined;
}
export declare function list(client: PoolClient, companyId: string, filter: FollowUpFilter, page: number, pageSize: number): Promise<{
    rows: FollowUpRow[];
    total: number;
}>;
/** D9: counts of open follow-ups on the sides the caller may see, by due date against the IST `today`. */
export declare function summary(client: PoolClient, companyId: string, sides: OutstandingSide[], userId: string, today: string): Promise<{
    dueToday: number;
    overdue: number;
    assignedToMeDue: number;
}>;
/** D10: the earliest open follow-up per party on one side. */
export declare function earliestOpenByParty(client: PoolClient, companyId: string, side: OutstandingSide, partyIds: string[]): Promise<Map<string, {
    id: string;
    dueOn: string;
}>>;
