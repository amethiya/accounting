import type { ClientRequestLinkSummary } from '@books/shared';
import type { PoolClient } from 'pg';
import type { ClientRequestMessageRow, ClientRequestRow } from './client-requests.types.js';
/** Today in the company's calendar (Asia/Kolkata, as the other modules). */
export declare function today(client: PoolClient): Promise<string>;
/** Serialises numbering per company: a plain counter, not the gapless FY series (D11). Released at COMMIT. */
export declare function lockNumbering(client: PoolClient, companyId: string): Promise<void>;
export declare function nextSeq(client: PoolClient, companyId: string): Promise<number>;
export interface NewRequest {
    companyId: string;
    seq: number;
    kind: ClientRequestRow['kind'];
    waitingOn: ClientRequestRow['waitingOn'];
    raisedSide: ClientRequestRow['raisedSide'];
    caFirmId: string;
    title: string;
    priority: ClientRequestRow['priority'];
    dueOn: string | null;
    periodLabel: string | null;
    linkType: string | null;
    linkId: string | null;
    linkedSummary: ClientRequestLinkSummary | null;
    createdBy: string;
}
export declare function insertRequest(client: PoolClient, n: NewRequest): Promise<string>;
export declare function findById(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<ClientRequestRow | null>;
export interface ListFilter {
    /** Link types the caller may see; a linked request of any other type is excluded (D6). */
    visibleLinkTypes: string[];
    statuses: string[];
    kinds?: string[];
    waitingOn?: 'client' | 'practice';
    overdue?: boolean;
    search?: string;
}
export type SortKey = 'lastActivity:desc' | 'dueOn:asc' | 'createdAt:desc';
export declare function list(client: PoolClient, companyId: string, f: ListFilter, sort: SortKey, practiceSide: boolean, page: number, pageSize: number): Promise<{
    rows: ClientRequestRow[];
    total: number;
}>;
export declare function counts(client: PoolClient, companyId: string, visibleLinkTypes: string[], side: 'client' | 'practice'): Promise<{
    waitingOnMe: number;
    waitingOnOther: number;
    overdue: number;
    resolvedLast30: number;
}>;
export interface RequestPatch {
    title?: string;
    priority?: string;
    /** `null` clears the date; undefined leaves it. */
    dueOn?: string | null;
    status?: 'open' | 'resolved' | 'cancelled';
    waitingOn?: 'client' | 'practice';
    resolved?: {
        by: string;
    } | 'clear';
    cancelled?: {
        by: string;
    };
    /** A shared message or an event: bumps the shared activity columns and the actor side. */
    sharedActivity?: {
        side: 'client' | 'practice';
        countsAsMessage: boolean;
    };
    /** An internal note: moves only the practice-side activity time. */
    internalActivity?: boolean;
    /** T-1802: live shared files added (positive) or removed (negative). */
    fileCountDelta?: number;
    /** Bump `version` (every change a client can see). */
    bumpVersion: boolean;
}
export declare function patch(client: PoolClient, companyId: string, id: string, p: RequestPatch): Promise<void>;
export interface NewMessage {
    companyId: string;
    requestId: string;
    kind: 'message' | 'event';
    event: ClientRequestMessageRow['event'];
    visibility: 'shared' | 'internal';
    body: string | null;
    authorId: string;
    authorSide: 'client' | 'practice';
    viaType: string;
    viaId: string | null;
    /** T-1802: set in the INSERT (the thread is append-only); lets a message carry files and no text. */
    hasFiles?: boolean;
}
export declare function insertMessage(client: PoolClient, m: NewMessage): Promise<ClientRequestMessageRow>;
export declare function listMessages(client: PoolClient, companyId: string, requestId: string, includeInternal: boolean): Promise<ClientRequestMessageRow[]>;
/** One batch for a page: who raised each request (the `raised` event row). */
export declare function listRaisedEvents(client: PoolClient, companyId: string, requestIds: string[]): Promise<{
    requestId: string;
    authorId: string;
    viaType: string;
    viaId: string | null;
}[]>;
/** Open requests waiting on `side`: overdue first, then `due_on` (nulls last), then the newest activity. */
export declare function topWaiting(client: PoolClient, companyId: string, visibleLinkTypes: string[], side: 'client' | 'practice', limit: number): Promise<ClientRequestRow[]>;
export interface ThreadEntryRow {
    requestId: string;
    seq: number;
    title: string;
    kind: 'message' | 'event';
    event: ClientRequestMessageRow['event'];
    authorId: string;
    viaType: string;
    viaId: string | null;
    at: string;
}
/**
 * Shared thread entries written by `authorSide` in the last `days` days, newest first, on requests whose link type the
 * caller may see. Internal notes are never selected (D4).
 */
export declare function recentSharedEntries(client: PoolClient, companyId: string, visibleLinkTypes: string[], authorSide: 'client' | 'practice', days: number, limit: number): Promise<ThreadEntryRow[]>;
