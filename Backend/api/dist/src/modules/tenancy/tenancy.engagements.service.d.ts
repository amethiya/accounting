import type { AccessEntry, AccessListQuery, CreateClientBody, Engagement, EngagementList, EngagementListQuery, LinkClientBody, Paginated, SetStaffBody } from '@books/shared';
import type { PoolClient } from 'pg';
import * as repo from './tenancy.repository.js';
import { type Actor } from './tenancy.service.js';
import type { TenancyContext } from '../../common/context.js';
/**
 * T-0702: the firm-route reach rule (`resolveFirmActing`) for the users module,
 * which owns the firm's members list and its role changes but must not
 * duplicate this containment. Returns the firm row.
 */
export declare function resolveFirmReach(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string): Promise<repo.CaFirmRow>;
/** #6 `GET /ca-firms/:firmId/clients`. */
export declare function listFirmClients(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string, query: EngagementListQuery): Promise<EngagementList>;
/** #7 `POST /ca-firms/:firmId/clients`: new company, masters, active engagement, managing firm — one transaction. */
export declare function createClient(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string, body: CreateClientBody, actor: Actor): Promise<Engagement>;
/** #8 `POST /ca-firms/:firmId/clients/link`: partner / platform only (D9). */
export declare function linkClient(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string, body: LinkClientBody, actor: Actor): Promise<{
    engagement: Engagement;
    created: boolean;
}>;
/** #9 `POST /ca-firms/:firmId/clients/:engagementId/end`. */
export declare function endEngagement(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string, engagementId: string, actor: Actor): Promise<Engagement>;
/** #11 `PUT /ca-firms/:firmId/clients/:engagementId/staff`: replaces the whole set, all or nothing. */
export declare function setEngagementStaff(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string, engagementId: string, body: SetStaffBody, actor: Actor): Promise<Engagement>;
/** #12 `GET /companies/:id/access`. */
export declare function listAccess(client: PoolClient, tenancy: TenancyContext, companyId: string, query: AccessListQuery): Promise<Paginated<AccessEntry>>;
/** #13 `POST /companies/:id/access/:engagementId/revoke`: takes effect on the next request (no cache). */
export declare function revokeAccess(client: PoolClient, userId: string, tenancy: TenancyContext, companyId: string, engagementId: string, actor: Actor): Promise<AccessEntry>;
/** #14 `POST /companies/:id/access/:engagementId/restore`: only a client-revoked engagement. */
export declare function restoreAccess(client: PoolClient, userId: string, tenancy: TenancyContext, companyId: string, engagementId: string, actor: Actor): Promise<AccessEntry>;
