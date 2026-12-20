import type { AuditActor as AuditActorView, AuditDetailResponse, AuditFacetsQuery, AuditFacetsResponse, AuditFilters, AuditListQuery, AuditListResponse } from '@books/shared';
import type { PoolClient } from 'pg';
import * as repo from './audit.repository.js';
import type { AuditEvent, AuditWriter } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
/**
 * Strips anything secret before it is written. The convention is that callers
 * do not put secrets in `summary`; this exists because a convention is not a
 * guarantee, and an audit row can never be edited afterwards to remove one.
 */
export declare function redact(value: unknown, depth?: number): unknown;
export interface AuditActor {
    userId?: string | undefined;
    ip?: string | undefined;
    requestId?: string | undefined;
}
/** Write inside an existing request transaction. Preferred where one exists. */
export declare function recordOn(client: PoolClient, event: AuditEvent, actor?: AuditActor): Promise<void>;
/**
 * See `AuditWriter.recordOnAcrossScopes`. Reads the request's scope type,
 * widens it to platform for the INSERT only, and restores it, all inside the
 * request transaction (`is_local`), so a failure rolls back with everything else.
 */
export declare function recordOnAcrossScopes(client: PoolClient, event: AuditEvent, actor?: AuditActor): Promise<void>;
export declare const auditWriter: AuditWriter;
export declare function assertDateOrder(fromDate: string | undefined, toDate: string | undefined): void;
export declare function actorsById(ids: Array<string | null>): Promise<Map<string, AuditActorView>>;
/** Filters that only a platform caller may use are dropped for everyone else (ignored, not an error). */
export declare function scopedFilter(query: AuditFilters, tenancy: TenancyContext): repo.AuditFilter;
export declare function companyNamesFor(client: PoolClient, tenancy: TenancyContext, rows: repo.AuditRow[]): Promise<Map<string, string>>;
export declare function listAudit(client: PoolClient, tenancy: TenancyContext, query: AuditListQuery): Promise<AuditListResponse>;
export declare function getAuditEntry(client: PoolClient, tenancy: TenancyContext, id: string): Promise<AuditDetailResponse>;
export declare function getAuditFacets(client: PoolClient, tenancy: TenancyContext, query: AuditFacetsQuery): Promise<AuditFacetsResponse>;
