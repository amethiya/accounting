import type { PermissionKey } from '../db/seeds/permission-matrix.js';

/**
 * What the plugins attach to a request, and in what order.
 *
 *   auth.plugin     → request.auth      (who, and which session)
 *   tenancy.plugin  → request.tenancy   (which scope they are acting in)
 *   rbac.plugin     → checks the route's requiredPermission against both
 *
 * Every module reads these; none of them writes them. Declared in one place so
 * the three plugins cannot drift apart on the shape.
 */

export type ScopeType = 'platform' | 'partner' | 'ca_firm' | 'company';

export interface AuthContext {
  userId: string;
  /** The `sid` claim: the row in user_sessions this request belongs to. */
  sessionId: string;
  email: string;
}

/**
 * The one assignment that admitted a company request (T-0601 D2): a company
 * role, a firm role with an engagement, a partner role, or platform. Never a
 * union across tiers.
 */
export interface AdmissionVia {
  scopeType: ScopeType;
  /** Null only for platform. */
  scopeId: string | null;
}

export interface TenancyContext {
  scopeType: ScopeType;
  /** Null only for platform scope. */
  scopeId: string | null;
  /** Set when acting inside a company; drives the RLS session variable. */
  companyId: string | null;
  partnerId: string | null;
  /** Set when acting AS a ca_firm (`scopeType = 'ca_firm'`); drives `app.ca_firm_id`. */
  caFirmId: string | null;
  /** Set exactly when `scopeType = 'company'` and a company was admitted (T-0601 D2). */
  via: AdmissionVia | null;
  /** M46: the company approved this platform user's read-only support window, and it is open right now. */
  supportAccess?: { id: string; expiresAt: string };
}

/**
 * The scope whose roles decide this request's permissions (T-0601 D4): the
 * admitting assignment for a company request, the acting scope otherwise.
 */
export function permissionScopeOf(tenancy: TenancyContext): AdmissionVia {
  return tenancy.via ?? { scopeType: tenancy.scopeType, scopeId: tenancy.scopeId };
}

/**
 * Declared on a route so `rbac.plugin` can enforce it. A route that omits this
 * is DENIED — enforcement is fail-closed (HANDOFF §5.4). Routes that are
 * genuinely public must say so explicitly with `public: true`.
 *
 * `selfService` covers the one gap the `<module>.<action>` permission grammar
 * (HANDOFF §5.2) does not model: an authenticated user acting on their own
 * account — logout, change-password, MFA enrol/verify/disable, `/me`. These
 * are not scoped to a company/partner/CA-firm resource at all (a brand-new
 * user with zero role assignments must still be able to log out), so forcing
 * them through `requiredPermission` + a resolved tenancy scope would either
 * deny users who hold no assignments yet or require inventing a permission
 * key that does not describe a real resource. `selfService: true` still
 * requires `request.auth` (auth.plugin.ts's JWT + Redis session check must
 * have passed) — it is an explicit, auditable opt-out of the permission
 * check specifically, not of authentication, and unlike an omitted config it
 * can never be reached by accident.
 */
export interface RouteAuthConfig {
  requiredPermission?: PermissionKey;
  public?: boolean;
  selfService?: boolean;
  /**
   * T-0601 D7. Allowed only together with `requiredPermission`. The rbac
   * plugin passes the route when the caller holds the key in AT LEAST ONE of
   * their assignment scopes, so discovery works before any scope is chosen.
   * The service MUST then check the key against each target's own `via` set.
   * Used only by `GET /companies`, `GET /companies/:id` and
   * `POST /companies/:id/switch`.
   */
  scopeIndependent?: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
    tenancy?: TenancyContext;
  }
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- module augmentation requires `interface`, not a type alias, to merge into Fastify's declaration.
  interface FastifyContextConfig extends RouteAuthConfig {}
}

export {};
