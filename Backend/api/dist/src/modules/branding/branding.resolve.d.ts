import type { PoolClient } from 'pg';
import * as repo from './branding.repository.js';
/**
 * T-2302 D2 / D3: which brand applies. Two entry points, both returning an ACTIVE brand row, never an error for an
 * unknown input (a guessed slug must reveal nothing):
 *   - `resolveBrandForHost`: a browser's host. `<label>.PLATFORM_BASE_DOMAIN` -> that active partner's active brand.
 *   - `resolveBrandForScope`: server output with no host (emails, PDFs). Company/firm -> its partner's brand.
 * Custom domains (Q-WL-01 A: later) plug in at `partnerIdForHost` only.
 */
export interface ResolvedBrand {
    row: repo.BrandRow;
    platformDefault: repo.BrandRow;
    source: 'host' | 'default';
}
/** Lower-case, drop a port and a trailing dot. IPv6 literals (`[::1]:80`) are returned as-is and never match a partner. */
export declare function normalizeHost(raw: string): string;
/** The partner sub-domain label of `host`, or null for the base domain, `www`, an IP, empty or any other host. */
export declare function partnerLabelOf(host: string, baseDomain?: string): string | null;
export declare function resolveBrandForHost(client: PoolClient, rawHost: string): Promise<ResolvedBrand>;
export type BrandScopeType = 'platform' | 'partner' | 'ca_firm' | 'company';
export declare function resolveBrandForScope(client: PoolClient, scopeType: BrandScopeType, scopeId: string | null): Promise<ResolvedBrand>;
