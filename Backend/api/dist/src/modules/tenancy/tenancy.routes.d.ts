import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * B6 fix (T-0205) routed the companies half of this module: list the
 * companies the caller can act in, switch the active one, and create/edit
 * one. The three read/switch routes below carry a `requiredPermission`
 * rather than `selfService` — they ARE resource-accessing routes (they
 * read/select a `companies` row), so HANDOFF §5.4's "every route declares a
 * permission" rule applies; they require `company.view`, which every seeded
 * role holds. Create/update are gated by `company.create`/`company.edit`,
 * backed by `tenancy.service.ts`'s scope-containment checks and the RLS
 * insert/update checks on `companies` underneath.
 *
 * T-0209 finishes the module: partners, CA firms and company memberships.
 * Every route below carries a scope-containment check in
 * `tenancy.service.ts` on top of its declared permission — the permission
 * key alone is never sufficient (`company.create`/`.edit` are held by roles,
 * e.g. Business Owner, that must never be able to mint a partner or CA firm;
 * containment is what actually stops them). `ca_firm_clients` (CA-firm
 * client assignment) remains the only unrouted part of this module —
 * deliberately: it is the client-engagement model Phase 6 (CA Workspace)
 * designs around, and gets its own ticket ahead of that phase.
 */
export declare const tenancyRoutes: FastifyPluginAsyncZod;
