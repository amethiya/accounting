import type { DemoIds } from './t0209-fixtures.js';
import { permissionsForRole, type ScopeType } from '../../../src/db/seeds/permission-matrix.js';

/**
 * The T-0209 route cases, factored out of the (three, rate-limit-sized —
 * see each test file's header comment) permission-matrix test files so the
 * oracle logic lives in exactly one place.
 */

export type Outcome = 'success' | 'forbidden' | 'not_found';

export interface RouteCase {
  name: string;
  permKey: string;
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: () => string;
  /** A function, not a static value: some bodies need an id only known once fixtures are set up in `beforeAll`. */
  body?: () => Record<string, unknown>;
  successStatus: number;
  /** Given the role holds `permKey`, does it also clear containment? */
  containmentPasses: (scopeType: ScopeType, slug: string) => boolean;
  /** What a key-holder who fails containment gets back — 403 for every route except the two `:id` getters (404, existence not disclosed). */
  containmentFailOutcome: Outcome;
  /** Sent as `X-Company-Id` when set. */
  companyId?: () => string;
  /** Creates the rows one call needs, just before it, and returns the path and body to send. */
  prepare?: () => Promise<{ path: string; body?: Record<string, unknown> }>;
}

export function buildPartnerRoutes(getDemo: () => DemoIds): RouteCase[] {
  return [
    {
      name: 'GET /partners',
      permKey: 'company.view',
      method: 'get',
      path: () => '/api/v1/partners',
      successStatus: 200,
      containmentPasses: () => true,
      containmentFailOutcome: 'forbidden',
    },
    {
      name: 'GET /partners/:id',
      permKey: 'company.view',
      method: 'get',
      path: () => `/api/v1/partners/${getDemo().partnerId}`,
      successStatus: 200,
      containmentPasses: (s) => s === 'platform' || s === 'partner',
      containmentFailOutcome: 'not_found',
    },
    {
      name: 'POST /partners',
      permKey: 'company.create',
      method: 'post',
      path: () => '/api/v1/partners',
      body: () => ({ name: 'Perm Matrix Partner', slug: `perm-matrix-partner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
      successStatus: 201,
      containmentPasses: (s) => s === 'platform',
      containmentFailOutcome: 'forbidden',
    },
    {
      name: 'PATCH /partners/:id',
      permKey: 'company.edit',
      method: 'patch',
      path: () => `/api/v1/partners/${getDemo().partnerId}`,
      body: () => ({ name: 'Demo Partner' }),
      successStatus: 200,
      containmentPasses: (s) => s === 'platform' || s === 'partner',
      containmentFailOutcome: 'forbidden',
    },
  ];
}

export function buildCaFirmRoutes(getDemo: () => DemoIds): RouteCase[] {
  return [
    {
      name: 'GET /ca-firms',
      permKey: 'company.view',
      method: 'get',
      path: () => '/api/v1/ca-firms',
      successStatus: 200,
      containmentPasses: () => true,
      containmentFailOutcome: 'forbidden',
    },
    {
      name: 'GET /ca-firms/:id',
      permKey: 'company.view',
      method: 'get',
      path: () => `/api/v1/ca-firms/${getDemo().caFirmId}`,
      successStatus: 200,
      // Visible to every scope type for THIS target under the demo topology
      // (platform: all; partner: owns it; ca_firm: is it; company: engaged
      // client — seed-demo.ts's ensureCaFirmClient). Genuine RLS-driven 404
      // against a FOREIGN firm is covered by the cross-tenant suite.
      containmentPasses: () => true,
      containmentFailOutcome: 'not_found',
    },
    {
      name: 'POST /ca-firms',
      permKey: 'company.create',
      method: 'post',
      path: () => '/api/v1/ca-firms',
      body: () => ({ name: `Perm Matrix CA Firm ${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
      successStatus: 201,
      containmentPasses: (s) => s === 'platform' || s === 'partner',
      containmentFailOutcome: 'forbidden',
    },
    {
      name: 'PATCH /ca-firms/:id',
      permKey: 'company.edit',
      method: 'patch',
      path: () => `/api/v1/ca-firms/${getDemo().caFirmId}`,
      body: () => ({ name: 'Demo CA Firm' }),
      successStatus: 200,
      containmentPasses: (s) => s === 'platform' || s === 'partner',
      containmentFailOutcome: 'forbidden',
    },
  ];
}

/**
 * T-0702's company member routes, which replaced T-0209's `/memberships`
 * family. Only the client side may use them: a company role or the platform.
 * A CA-firm or partner role that is admitted to this company and holds the key
 * is still refused (`USERS_MANAGED_BY_CLIENT`).
 */
export function buildMemberRoutes(getDemo: () => DemoIds, newMember: (state: 'active' | 'deactivated') => Promise<{ userId: string; roleId: string }>): RouteCase[] {
  const members = () => `/api/v1/companies/${getDemo().companyAId}/members`;
  const clientSide = (s: ScopeType) => s === 'company' || s === 'platform';
  /** Taking roles away or giving them back also needs every permission those roles carry (T-0701). */
  const coversTarget = (s: ScopeType, slug: string) => {
    const held = permissionsForRole(slug);
    return clientSide(s) && permissionsForRole('sales-user').every((key) => held.includes(key));
  };
  const shared = { path: members, successStatus: 200, containmentPasses: clientSide, containmentFailOutcome: 'forbidden', companyId: () => getDemo().companyAId } as const;
  return [
    { ...shared, name: 'GET /companies/:id/members', permKey: 'users.view', method: 'get' },
    {
      ...shared,
      name: 'GET /companies/:id/members/:userId',
      permKey: 'users.view',
      method: 'get',
      prepare: async () => ({ path: `${members()}/${(await newMember('active')).userId}` }),
    },
    {
      ...shared,
      name: 'PUT /companies/:id/members/:userId/roles',
      permKey: 'users.edit',
      method: 'put',
      prepare: async () => {
        const target = await newMember('active');
        return { path: `${members()}/${target.userId}/roles`, body: { roleIds: [target.roleId] } };
      },
    },
    {
      ...shared,
      name: 'POST /companies/:id/members/:userId/deactivate',
      containmentPasses: coversTarget,
      permKey: 'users.edit',
      method: 'post',
      prepare: async () => ({ path: `${members()}/${(await newMember('active')).userId}/deactivate` }),
    },
    {
      ...shared,
      name: 'POST /companies/:id/members/:userId/reactivate',
      containmentPasses: coversTarget,
      permKey: 'users.edit',
      method: 'post',
      prepare: async () => ({ path: `${members()}/${(await newMember('deactivated')).userId}/reactivate`, body: {} }),
    },
  ];
}
