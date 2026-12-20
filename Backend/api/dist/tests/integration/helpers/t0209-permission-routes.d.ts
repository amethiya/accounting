import type { DemoIds } from './t0209-fixtures.js';
import type { ScopeType } from '../../../src/db/seeds/permission-matrix.js';
/**
 * The 11 T-0209 route cases, factored out of the (three, rate-limit-sized —
 * see each test file's header comment) permission-matrix test files so the
 * oracle logic lives in exactly one place.
 */
export type Outcome = 'success' | 'forbidden' | 'not_found';
export interface RouteCase {
    name: string;
    permKey: string;
    method: 'get' | 'post' | 'patch' | 'delete';
    path: () => string;
    /** A function, not a static value — some bodies (membership POST) need an id only known once fixtures are set up in `beforeAll`. */
    body?: () => Record<string, unknown>;
    successStatus: number;
    /** Given the role holds `permKey`, does it also clear containment? */
    containmentPasses: (scopeType: ScopeType) => boolean;
    /** What a key-holder who fails containment gets back — 403 for every route except the two `:id` getters (404, existence not disclosed). */
    containmentFailOutcome: Outcome;
    /** Set for the membership DELETE case: needs a fresh row created just before the call, only on the success path. */
    needsFreshMembershipRow?: boolean;
}
export declare function buildPartnerRoutes(getDemo: () => DemoIds): RouteCase[];
export declare function buildCaFirmRoutes(getDemo: () => DemoIds): RouteCase[];
export declare function buildMembershipRoutes(getDemo: () => DemoIds, getMembershipTargetUserId: () => string): RouteCase[];
