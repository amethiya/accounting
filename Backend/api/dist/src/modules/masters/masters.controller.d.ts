import type { FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import type { Actor } from './masters.service.js';
import type { AuthContext, TenancyContext } from '../../common/context.js';
/**
 * Small HTTP-translation helpers shared by every masters route
 * (`masters.resource.ts`'s generic wiring, HANDOFF §3.1 — "controllers
 * translate HTTP ↔ service, no business logic"). Mirrors
 * `tenancy.controller.ts`'s own `requireCtx`/`actorFrom` pair.
 */
export interface RequestCtx {
    pg: PoolClient;
    auth: AuthContext;
    tenancy: TenancyContext;
    companyId: string;
}
/**
 * The company guard — T-0301's primary control against a platform-scoped
 * caller with no `X-Company-Id` reading every tenant's masters through
 * `app_is_platform_scope()`. Runs before any query, on all 40 routes: wired
 * as a `preValidation` hook (not `preHandler`) on each of the five route
 * registrations in `masters.resource.ts`, so it runs before Zod validates
 * the request body — a malformed body from a company-less caller still gets
 * `403 COMPANY_REQUIRED`, never `400`. Each handler also calls it directly to
 * obtain the typed `RequestCtx`.
 */
export declare function requireCompanyScope(request: FastifyRequest): RequestCtx;
export declare function actorFrom(request: FastifyRequest): Actor;
