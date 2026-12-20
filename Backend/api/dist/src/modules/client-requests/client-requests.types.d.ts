import type { ClientRequestEvent, ClientRequestKind, ClientRequestLinkSummary, ClientRequestPriority, ClientRequestSide, ClientRequestStatus } from '@books/shared';
import type { PoolClient } from 'pg';
import type { AdmissionVia } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * T-1801 - everything a client-requests service function receives. Runs in the CALLER's request transaction
 * (never begins or commits). Structurally compatible with the review module's context, so the review adapters
 * and `shapeActors` accept it without a cast.
 */
export interface ClientRequestCtx {
    client: PoolClient;
    companyId: string;
    actor: {
        userId: string;
        ip?: string;
        requestId?: string;
    };
    /** `request.tenancy.via` (T-0601 D2): the admitting assignment. Its scope type decides the side (D3). */
    via: AdmissionVia;
    /** The admitting assignment's permission set (T-0601 D4). */
    permissions: ReadonlySet<PermissionKey>;
}
/** The `client_requests` row, camel-cased. Timestamps are ISO strings, `due_on` is YYYY-MM-DD. */
export interface ClientRequestRow {
    id: string;
    companyId: string;
    seq: number;
    kind: ClientRequestKind;
    status: ClientRequestStatus;
    waitingOn: ClientRequestSide;
    raisedSide: ClientRequestSide;
    caFirmId: string;
    title: string;
    priority: ClientRequestPriority;
    dueOn: string | null;
    overdue: boolean;
    periodLabel: string | null;
    linkType: string | null;
    linkId: string | null;
    linkedSummary: ClientRequestLinkSummary | null;
    lastMessageAt: string;
    lastSharedMessageAt: string;
    sharedMessageCount: number;
    /** Shared plus internal; only meaningful for a practice-side reader (the query computes it for everyone). */
    allMessageCount: number;
    fileCount: number;
    lastActorSide: ClientRequestSide;
    version: number;
    createdBy: string;
    createdAt: string;
}
export interface ClientRequestMessageRow {
    id: string;
    requestId: string;
    kind: 'message' | 'event';
    event: ClientRequestEvent | null;
    visibility: 'shared' | 'internal';
    body: string | null;
    authorId: string;
    authorSide: ClientRequestSide;
    viaType: string;
    viaId: string | null;
    at: string;
}
/** D13: announced after COMMIT only. Never carries a message body. */
export interface ClientRequestDomainEvent {
    kind: 'raised' | 'replied' | 'resolved' | 'cancelled' | 'reopened';
    companyId: string;
    requestId: string;
    side: ClientRequestSide;
}
export type ClientRequestEventHandler = (event: ClientRequestDomainEvent) => void | Promise<void>;
