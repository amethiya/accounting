import { type Paginated } from '@books/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import type { z, ZodTypeAny } from 'zod';
import { type MasterStatusValue } from './masters.schema.js';
import type { Actor } from './masters.service.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * The five-route wiring shared by all eight masters resources (T-0301).
 * Mechanical HTTP <-> service translation only (HANDOFF §3.1) — every
 * business rule (uniqueness, in-use checks, cycle detection, control-ledger
 * creation) lives in the resource-specific functions in `masters.service.ts`,
 * never here.
 *
 * `requiredPermission` is never defaulted or inferred: each of the eight
 * call sites in `masters.routes.ts` passes its own `permissions` object with
 * literal `masters.view` / `masters.create` / `masters.edit` /
 * `masters.delete` values, so T-0207's `onRoute` enumeration sees a real,
 * per-route declaration rather than a helper's silent default.
 *
 * `requireCompanyScope` is wired as a `preValidation` hook on every one of
 * the five routes below (`companyGuard`) — NOT `preHandler`. Fastify's
 * request lifecycle runs `preValidation` before schema validation and
 * `preHandler` after it, so a `preHandler` guard would let Zod reject a
 * malformed body with `400` before the guard ever ran, giving a
 * platform-scoped caller with no `X-Company-Id` and a bad body a `400`
 * instead of the `403 COMPANY_REQUIRED` T-0301 AC 5 requires. `preValidation`
 * runs after the global `onRequest` auth/rbac/tenancy hooks (`app.ts`), so
 * `request.tenancy` is already populated by the time it runs. The handlers
 * below still call `requireCompanyScope` themselves to obtain the typed
 * `RequestCtx` (pg/companyId) they need — cheap and idempotent, and it keeps
 * the guard enforced even if a route's `preValidation` wiring is ever
 * removed by mistake.
 */
export interface MasterServiceOps<TRow, TListQuery, TCreateBody, TUpdateBody> {
    list(pg: PoolClient, companyId: string, query: TListQuery): Promise<Paginated<TRow>>;
    get(pg: PoolClient, companyId: string, id: string): Promise<TRow>;
    create(pg: PoolClient, companyId: string, body: TCreateBody, actor: Actor): Promise<TRow>;
    update(pg: PoolClient, companyId: string, id: string, body: TUpdateBody, actor: Actor): Promise<TRow>;
    setStatus(pg: PoolClient, companyId: string, id: string, status: MasterStatusValue, actor: Actor): Promise<TRow>;
}
export interface MasterResourcePermissions {
    view: PermissionKey;
    create: PermissionKey;
    edit: PermissionKey;
    delete: PermissionKey;
}
export interface MasterResourceConfig<TResponse extends ZodTypeAny, TListQuery extends ZodTypeAny, TCreateBody extends ZodTypeAny, TUpdateBody extends ZodTypeAny, TRow = z.infer<TResponse>> {
    /** URL segment, e.g. `ledger-groups`. */
    path: string;
    responseSchema: TResponse;
    /**
     * `masterListQuery` extended with this resource's own extra filters (e.g.
     * `parentId`/`nature` for ledger-groups, `type` for parties) — per the
     * ticket's per-resource filter table. A resource with no extra filters
     * still passes `masterListQuery` itself here explicitly; Zod strips
     * unknown querystring keys by default, so an extra filter that isn't
     * declared on THIS schema would silently vanish before the service ever
     * saw it.
     */
    listQuerySchema: TListQuery;
    createBodySchema: TCreateBody;
    updateBodySchema: TUpdateBody;
    permissions: MasterResourcePermissions;
    ops: MasterServiceOps<TRow, z.infer<TListQuery>, z.infer<TCreateBody>, z.infer<TUpdateBody>>;
    /**
     * Optional field-level rules (T-1209), for a resource whose stored row is not
     * what every caller may see. `present` maps a service row to the response
     * (applied to every list item and every single-row reply); `authorizeWrite`
     * runs before a create or update reaches the service and throws to refuse.
     * Both are given the request, so they can resolve the caller's permissions.
     */
    fieldRules?: {
        present(request: FastifyRequest, row: TRow): Promise<z.infer<TResponse>>;
        authorizeWrite?(request: FastifyRequest, body: unknown): Promise<void>;
    };
}
/**
 * `app` is typed as a plain `FastifyInstance` here, not the
 * `ZodTypeProvider`-flavoured one `masters.routes.ts` itself is written
 * against. `fastify-type-provider-zod`'s response-type resolution cannot
 * resolve a still-generic Zod schema (`TResponse`, not yet bound to a
 * concrete type at this function's definition site) and TypeScript infers
 * the handler's return type as `Promise<never>` — a real limitation of that
 * package's conditional types under genericity, not a runtime issue: the
 * app-wide `validatorCompiler`/`serializerCompiler` (`app.ts`) still
 * validate and serialize every one of these routes against its schema at
 * request time regardless of which type this file uses to describe `app`.
 * Request data is read with an explicit `as` cast below (the same pattern
 * `tenancy.controller.ts` uses for every handler), which is safe precisely
 * because Zod already validated it by the time the handler runs.
 */
export declare function registerMasterResource<TResponse extends ZodTypeAny, TListQuery extends ZodTypeAny, TCreateBody extends ZodTypeAny, TUpdateBody extends ZodTypeAny, TRow = z.infer<TResponse>>(app: FastifyInstance, config: MasterResourceConfig<TResponse, TListQuery, TCreateBody, TUpdateBody, TRow>): void;
