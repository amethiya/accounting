import type { PoolClient } from 'pg';

import * as domainsRepo from './branding.domains.repository.js';
import * as repo from './branding.repository.js';
import { env } from '../../config/env.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2302 D2 / D3: which brand applies. Two entry points, both returning an ACTIVE brand row, never an error for an
 * unknown input (a guessed slug must reveal nothing):
 *   - `resolveBrandForHost`: a browser's host. `<label>.PLATFORM_BASE_DOMAIN` -> that active partner's active brand.
 *   - `resolveBrandForScope`: server output with no host (emails, PDFs). Company/firm -> its partner's brand.
 *     A partner's own connected domain (T-5601) works the same way.
 */
export interface ResolvedBrand {
  row: repo.BrandRow;
  platformDefault: repo.BrandRow;
  source: 'host' | 'default';
}

const LABEL = /^[a-z0-9-]{1,63}$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Lower-case, drop a port and a trailing dot. IPv6 literals (`[::1]:80`) are returned as-is and never match a partner. */
export function normalizeHost(raw: string): string {
  let host = raw.trim().toLowerCase();
  if (host.startsWith('[')) return host;
  const colon = host.lastIndexOf(':');
  if (colon !== -1) host = host.slice(0, colon);
  return host.replace(/\.+$/, '');
}

/** The partner sub-domain label of `host`, or null for the base domain, `www`, an IP, empty or any other host. */
export function partnerLabelOf(host: string, baseDomain: string = env.PLATFORM_BASE_DOMAIN): string | null {
  const base = normalizeHost(baseDomain);
  if (host === '' || host === base || host === `www.${base}` || IPV4.test(host) || host.startsWith('[')) return null;
  const suffix = `.${base}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return LABEL.test(label) ? label : null;
}

async function platformDefaultOf(client: PoolClient): Promise<repo.BrandRow> {
  const row = await repo.findPlatformDefault(client);
  if (!row) throw new Error('No brand is available: the platform default brand is missing. Run "pnpm db:seed".');
  return row;
}

async function activePartnerBrand(client: PoolClient, partnerId: string): Promise<repo.BrandRow | null> {
  const row = await repo.findByPartnerId(client, partnerId);
  return row && row.status === 'active' ? row : null;
}

export async function resolveBrandForHost(client: PoolClient, rawHost: string): Promise<ResolvedBrand> {
  const platformDefault = await platformDefaultOf(client);
  const host = normalizeHost(rawHost);
  const label = partnerLabelOf(host);
  const partnerId = label ? await tenancyService.findActivePartnerIdBySlug(client, label) : await domainsRepo.findActivePartnerIdByHost(client, host);
  const row = partnerId ? await activePartnerBrand(client, partnerId) : null;
  return row ? { row, platformDefault, source: 'host' } : { row: platformDefault, platformDefault, source: 'default' };
}

export type BrandScopeType = 'platform' | 'partner' | 'ca_firm' | 'company';

export async function resolveBrandForScope(client: PoolClient, scopeType: BrandScopeType, scopeId: string | null): Promise<ResolvedBrand> {
  const platformDefault = await platformDefaultOf(client);
  let partnerId: string | null = null;
  if (scopeId) {
    if (scopeType === 'company') partnerId = await tenancyService.getCompanyPartnerId(client, scopeId);
    else if (scopeType === 'ca_firm') partnerId = await tenancyService.getCaFirmPartnerId(client, scopeId);
    else if (scopeType === 'partner') partnerId = scopeId;
  }
  const row = partnerId ? await activePartnerBrand(client, partnerId) : null;
  return row ? { row, platformDefault, source: 'host' } : { row: platformDefault, platformDefault, source: 'default' };
}
