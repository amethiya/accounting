import { type ClientActivityItem, type ClientHomeRequests, type ClientRequestCountsView, type ClientRequestDetailView, type ClientRequestFileView, type ClientRequestListQuery, type ClientRequestSide, type ClientRequestSummaryView, type CreateClientRequestBody, type Paginated, type ReplyClientRequestBody, type TransitionClientRequestBody, type UpdateClientRequestBody } from '@books/shared';
import type { PoolClient } from 'pg';
import * as filesRepo from './client-requests.files.repository.js';
import type { ClientRequestCtx, ClientRequestDomainEvent, ClientRequestRow } from './client-requests.types.js';
import type { TenancyContext } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * T-1801 - client requests: voucher queries, document requests and client questions between a company and its
 * accounting firm. Status (`open` / `resolved` / `cancelled`) and whose turn it is (`waitingOn`) are separate.
 * Keys are the existing `tasks.*` ones (Q-ROLE-04 A); the side of the caller comes from the admitting assignment
 * (D3), never from the client. Nothing here touches the books.
 */
export declare function buildCtx(input: {
    client: PoolClient;
    companyId: string;
    userId: string;
    ip?: string;
    requestId?: string;
    tenancy: TenancyContext;
}): Promise<ClientRequestCtx>;
/** D3: `ca_firm` admission is the practice side, `company` the client side; platform and partner are neither. */
export declare function sideOf(ctx: ClientRequestCtx): ClientRequestSide;
export declare function requireKey(ctx: ClientRequestCtx, key: PermissionKey): void;
export declare const other: (side: ClientRequestSide) => ClientRequestSide;
export declare const refOf: (row: Pick<ClientRequestRow, "seq">) => string;
/** T-1802: files shaped for the caller (a client sees the firm, not the person - the `reviewActor` rule). */
export declare function toFileViews(ctx: ClientRequestCtx, rows: filesRepo.FileRow[]): Promise<ClientRequestFileView[]>;
export declare function detailOf(ctx: ClientRequestCtx, side: ClientRequestSide, row: ClientRequestRow): Promise<ClientRequestDetailView>;
/** D6: a request linked to an item the caller cannot view does not exist for them. */
export declare function loadVisible(ctx: ClientRequestCtx, id: string, forUpdate?: boolean): Promise<ClientRequestRow>;
export declare function announce(ctx: ClientRequestCtx, kind: ClientRequestDomainEvent['kind'], requestId: string, side: ClientRequestSide): void;
export declare function list(ctx: ClientRequestCtx, q: ClientRequestListQuery): Promise<Paginated<ClientRequestSummaryView>>;
export declare function counts(ctx: ClientRequestCtx): Promise<ClientRequestCountsView>;
export declare function get(ctx: ClientRequestCtx, id: string): Promise<ClientRequestDetailView>;
export declare function create(ctx: ClientRequestCtx, body: CreateClientRequestBody): Promise<ClientRequestDetailView>;
export declare function update(ctx: ClientRequestCtx, id: string, body: UpdateClientRequestBody): Promise<ClientRequestSummaryView>;
export declare function reply(ctx: ClientRequestCtx, id: string, body: ReplyClientRequestBody): Promise<ClientRequestDetailView>;
export declare const resolve: (ctx: ClientRequestCtx, id: string, body: TransitionClientRequestBody) => Promise<{
    capabilities: {
        canReply: boolean;
        canReplyInternal: boolean;
        canResolve: boolean;
        canCancel: boolean;
        canReopen: boolean;
        canEdit: boolean;
        canAttach: boolean;
    };
    request: {
        status: "open" | "cancelled" | "resolved";
        ref: string;
        kind: "document" | "query" | "question";
        id: string;
        version: number;
        createdAt: string;
        title: string;
        dueOn: string | null;
        priority: "normal" | "high";
        periodLabel: string | null;
        link: {
            type: string;
            id: string;
            summary: {
                number: string | null;
                date: string | null;
                counterpartyName: string | null;
                amount: string | null;
            } | null;
        } | null;
        waitingOn: "practice" | "client";
        overdue: boolean;
        raisedBy: {
            kind: "person";
            id: string;
            name: string;
        } | {
            kind: "firm";
            id: string;
            name: string;
        };
        raisedSide: "practice" | "client";
        lastActivityAt: string;
        messageCount: number;
        fileCount: number;
    };
    messages: {
        at: string;
        kind: "message" | "event";
        id: string;
        author: {
            kind: "person";
            id: string;
            name: string;
        } | {
            kind: "firm";
            id: string;
            name: string;
        };
        visibility: "internal" | "shared";
        body: string | null;
        side: "practice" | "client";
        files: {
            id: string;
            createdAt: string;
            messageId: string;
            fileName: string;
            contentType: string;
            sizeBytes: number;
            uploadedBy: {
                kind: "person";
                id: string;
                name: string;
            } | {
                kind: "firm";
                id: string;
                name: string;
            };
            removed: boolean;
        }[];
        event?: "cancelled" | "resolved" | "raised" | "reopened" | undefined;
    }[];
}>;
export declare const cancel: (ctx: ClientRequestCtx, id: string, body: TransitionClientRequestBody) => Promise<{
    capabilities: {
        canReply: boolean;
        canReplyInternal: boolean;
        canResolve: boolean;
        canCancel: boolean;
        canReopen: boolean;
        canEdit: boolean;
        canAttach: boolean;
    };
    request: {
        status: "open" | "cancelled" | "resolved";
        ref: string;
        kind: "document" | "query" | "question";
        id: string;
        version: number;
        createdAt: string;
        title: string;
        dueOn: string | null;
        priority: "normal" | "high";
        periodLabel: string | null;
        link: {
            type: string;
            id: string;
            summary: {
                number: string | null;
                date: string | null;
                counterpartyName: string | null;
                amount: string | null;
            } | null;
        } | null;
        waitingOn: "practice" | "client";
        overdue: boolean;
        raisedBy: {
            kind: "person";
            id: string;
            name: string;
        } | {
            kind: "firm";
            id: string;
            name: string;
        };
        raisedSide: "practice" | "client";
        lastActivityAt: string;
        messageCount: number;
        fileCount: number;
    };
    messages: {
        at: string;
        kind: "message" | "event";
        id: string;
        author: {
            kind: "person";
            id: string;
            name: string;
        } | {
            kind: "firm";
            id: string;
            name: string;
        };
        visibility: "internal" | "shared";
        body: string | null;
        side: "practice" | "client";
        files: {
            id: string;
            createdAt: string;
            messageId: string;
            fileName: string;
            contentType: string;
            sizeBytes: number;
            uploadedBy: {
                kind: "person";
                id: string;
                name: string;
            } | {
                kind: "firm";
                id: string;
                name: string;
            };
            removed: boolean;
        }[];
        event?: "cancelled" | "resolved" | "raised" | "reopened" | undefined;
    }[];
}>;
export declare const reopen: (ctx: ClientRequestCtx, id: string, body: TransitionClientRequestBody) => Promise<{
    capabilities: {
        canReply: boolean;
        canReplyInternal: boolean;
        canResolve: boolean;
        canCancel: boolean;
        canReopen: boolean;
        canEdit: boolean;
        canAttach: boolean;
    };
    request: {
        status: "open" | "cancelled" | "resolved";
        ref: string;
        kind: "document" | "query" | "question";
        id: string;
        version: number;
        createdAt: string;
        title: string;
        dueOn: string | null;
        priority: "normal" | "high";
        periodLabel: string | null;
        link: {
            type: string;
            id: string;
            summary: {
                number: string | null;
                date: string | null;
                counterpartyName: string | null;
                amount: string | null;
            } | null;
        } | null;
        waitingOn: "practice" | "client";
        overdue: boolean;
        raisedBy: {
            kind: "person";
            id: string;
            name: string;
        } | {
            kind: "firm";
            id: string;
            name: string;
        };
        raisedSide: "practice" | "client";
        lastActivityAt: string;
        messageCount: number;
        fileCount: number;
    };
    messages: {
        at: string;
        kind: "message" | "event";
        id: string;
        author: {
            kind: "person";
            id: string;
            name: string;
        } | {
            kind: "firm";
            id: string;
            name: string;
        };
        visibility: "internal" | "shared";
        body: string | null;
        side: "practice" | "client";
        files: {
            id: string;
            createdAt: string;
            messageId: string;
            fileName: string;
            contentType: string;
            sizeBytes: number;
            uploadedBy: {
                kind: "person";
                id: string;
                name: string;
            } | {
                kind: "firm";
                id: string;
                name: string;
            };
            removed: boolean;
        }[];
        event?: "cancelled" | "resolved" | "raised" | "reopened" | undefined;
    }[];
}>;
/** D5: the same counts as `GET /client-requests/counts` plus the top open requests waiting on the caller's side. */
export declare function homeSection(ctx: ClientRequestCtx): Promise<ClientHomeRequests>;
/** D4: the other side's shared thread entries for the home feed (a message or a request event), never internal notes. */
export declare function homeActivity(ctx: ClientRequestCtx, days: number, limit: number): Promise<ClientActivityItem[]>;
