import type { PoolClient } from 'pg';
import type { AuditEvent } from '../../common/audit-contract.js';
/**
 * Data access for the audit trail. Insert and read only — there is deliberately
 * no update or delete function here, and the database rejects both anyway
 * (migration 0001: BEGIN UPDATE/DELETE triggers plus revoked grants).
 */
export interface AuditRow {
    id: string;
    occurredAt: Date;
    actorUserId: string | null;
    actorIp: string | null;
    requestId: string | null;
    scopeType: string;
    scopeId: string | null;
    companyId: string | null;
    action: string;
    entityType: string | null;
    entityId: string | null;
    summary: Record<string, unknown> | null;
}
export interface InsertAuditInput extends AuditEvent {
    actorUserId?: string | undefined;
    actorIp?: string | undefined;
    requestId?: string | undefined;
}
export declare function insertAudit(client: PoolClient, input: InsertAuditInput): Promise<void>;
export interface AuditFilter {
    /** Asia/Kolkata calendar days, inclusive (T-4701 D3). */
    fromDate?: string | undefined;
    toDate?: string | undefined;
    /** Legacy ISO-datetime bounds. */
    from?: string | undefined;
    to?: string | undefined;
    action?: string | undefined;
    actionPrefix?: string | undefined;
    actorUserId?: string | undefined;
    entityType?: string | undefined;
    entityId?: string | undefined;
    requestId?: string | undefined;
    /** Only ever set by the service in platform scope. */
    companyId?: string | undefined;
    scopeType?: string | undefined;
}
export interface AuditPage extends AuditFilter {
    limit: number;
    offset: number;
}
/**
 * Reads are constrained by RLS as well as by these filters: the policies on `audit_log` only expose rows for the
 * company named in the session variables, the caller's own partner / CA-firm scope rows (T-4701 D1), or every row
 * in platform scope. The filters narrow; they do not authorise.
 */
export declare function listAudit(client: PoolClient, filter: AuditPage): Promise<{
    rows: AuditRow[];
    total: number;
}>;
/** One entry, if the caller's RLS lets them see it. `id` is digits only (validated at the boundary). */
export declare function findAuditById(client: PoolClient, id: string): Promise<AuditRow | null>;
/** Other visible rows carrying the same request id. */
export declare function countSameRequest(client: PoolClient, requestId: string, exceptId: string): Promise<number>;
export interface AuditFacetValues {
    actions: string[];
    entityTypes: string[];
    actorIds: string[];
    scopeTypes: string[];
}
/** Distinct values among visible rows in the window, each capped at 300 and sorted. */
export declare function facetValues(client: PoolClient, window: {
    fromDate: string;
    toDate: string;
}): Promise<AuditFacetValues>;
/** T-4702: count of rows matching a filter (export cap check). RLS still applies. */
export declare function countAudit(client: PoolClient, filter: AuditFilter): Promise<number>;
/** T-4702: one page of rows in the list's order (newest first), for the export loop. */
export declare function fetchAuditPage(client: PoolClient, filter: AuditPage): Promise<AuditRow[]>;
