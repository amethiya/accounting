import { DOMAIN_PROOF_LABEL, type PartnerDomainView } from '@books/shared';
import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { appUrlOf } from './branding.app-url.js';
import { findRecords } from './branding.dns.js';
import * as repo from './branding.domains.repository.js';
import type { BrandsCtx } from './branding.manage.service.js';
import { normalizeHost } from './branding.resolve.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { recordOn } from '../audit/audit.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-5601: a partner's own web address. It is used (brand by host, links in e-mails) only while `connected_at` is set,
 * and that needs both DNS records: one proves the domain is theirs, the other sends visitors here.
 */

/** Daily checks in a row without both records before links go back to the sub-domain. */
const MAX_FAILED_CHECKS = 3;

const baseDomain = (): string => normalizeHost(env.PLATFORM_BASE_DOMAIN);
/** The host name a partner's domain must point to. */
const target = (): string => normalizeHost(env.PARTNER_DOMAIN_TARGET ?? env.PLATFORM_BASE_DOMAIN);

const partnerSlugOf = async (ctx: BrandsCtx, partnerId: string): Promise<string> => {
  // A partner admin asking about another partner gets the same answer as for one that does not exist.
  if (ctx.scopeType === 'partner' && ctx.partnerId !== partnerId) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  const slug = await tenancyService.getPartnerSlug(ctx.client, partnerId);
  if (slug === null) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  return slug;
};

function toView(slug: string, row: repo.PartnerDomainRow | null): PartnerDomainView {
  return {
    defaultUrl: appUrlOf({ partnerSlug: slug, customHost: null }),
    hostingReady: target().includes('.'),
    domain: row && {
      hostname: row.hostname,
      url: appUrlOf({ partnerSlug: slug, customHost: row.hostname }),
      status: row.connectedAt === null ? 'waiting' : row.failedChecks > 0 ? 'problem' : 'connected',
      records: [
        { purpose: 'route', type: 'CNAME', name: row.hostname, value: target(), found: row.routeFound },
        { purpose: 'owner', type: 'TXT', name: `${DOMAIN_PROOF_LABEL}.${row.hostname}`, value: row.token, found: row.ownerFound },
      ],
      lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
      connectedAt: row.connectedAt?.toISOString() ?? null,
    },
  };
}

async function audit(ctx: BrandsCtx, action: string, partnerId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(ctx.client, { action, scopeType: ctx.scopeType, ...(ctx.scopeType === 'partner' ? { scopeId: partnerId } : {}), entityType: 'partner_domain', entityId: partnerId, summary }, ctx.actor);
}

export async function get(ctx: BrandsCtx, partnerId: string): Promise<PartnerDomainView> {
  return toView(await partnerSlugOf(ctx, partnerId), await repo.find(ctx.client, partnerId));
}

export async function set(ctx: BrandsCtx, partnerId: string, hostname: string): Promise<PartnerDomainView> {
  const slug = await partnerSlugOf(ctx, partnerId);
  const base = baseDomain();
  if ([base, target()].some((ours) => hostname === ours || hostname.endsWith(`.${ours}`))) throw new AppError('BRAND_DOMAIN_NOT_ALLOWED');
  const before = await repo.find(ctx.client, partnerId, true);
  // Saving the same address again must not take a working one down.
  if (before?.hostname === hostname) return toView(slug, before);
  if (await repo.connectedElsewhere(ctx.client, hostname, partnerId)) throw new AppError('BRAND_DOMAIN_TAKEN');
  await repo.put(ctx.client, partnerId, hostname, `verify-${randomBytes(20).toString('hex')}`, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.BRAND_DOMAIN_SET, partnerId, { from: before?.hostname ?? null, to: hostname });
  return toView(slug, await repo.find(ctx.client, partnerId));
}

/** Looks the two records up and saves the outcome. Returns whether the address is in use afterwards. */
async function runCheck(client: PoolClient, row: repo.PartnerDomainRow, countsAsFailure: boolean): Promise<boolean> {
  const found = await findRecords(row.hostname, `${DOMAIN_PROOF_LABEL}.${row.hostname}`, row.token, target());
  const both = found.owner && found.route;
  if (both && row.connectedAt === null && (await repo.connectedElsewhere(client, row.hostname, row.partnerId))) throw new AppError('BRAND_DOMAIN_TAKEN');
  const failedChecks = both || row.connectedAt === null ? 0 : row.failedChecks + (countsAsFailure || row.failedChecks === 0 ? 1 : 0);
  const connected = both || (row.connectedAt !== null && failedChecks < MAX_FAILED_CHECKS);
  await repo.saveCheck(client, row.partnerId, { ownerFound: found.owner, routeFound: found.route, connected, failedChecks: connected ? failedChecks : 0 });
  return connected;
}

/** "Check now". Pressing it many times never takes a working address down: only the daily check counts days. */
export async function check(ctx: BrandsCtx, partnerId: string): Promise<PartnerDomainView> {
  const slug = await partnerSlugOf(ctx, partnerId);
  const row = await repo.find(ctx.client, partnerId, true);
  if (!row) throw new AppError('BRAND_DOMAIN_NOT_SET');
  const connected = await runCheck(ctx.client, row, false);
  if (connected && row.connectedAt === null) await audit(ctx, AUDIT_ACTIONS.BRAND_DOMAIN_CONNECTED, partnerId, { hostname: row.hostname });
  return toView(slug, await repo.find(ctx.client, partnerId));
}

export async function remove(ctx: BrandsCtx, partnerId: string): Promise<PartnerDomainView> {
  const slug = await partnerSlugOf(ctx, partnerId);
  const row = await repo.find(ctx.client, partnerId, true);
  if (!row) throw new AppError('BRAND_DOMAIN_NOT_SET');
  await repo.remove(ctx.client, partnerId);
  await audit(ctx, AUDIT_ACTIONS.BRAND_DOMAIN_REMOVED, partnerId, { hostname: row.hostname });
  return toView(slug, null);
}

/** The addresses in use, by partner: for lists that show where each partner's people go. */
export const connectedHosts = repo.connectedHosts;

/** One transaction per address, so one bad domain never stops the others. */
export async function recheckAll(pool: Pool): Promise<{ checked: number; connected: number; failed: number }> {
  const inPlatformSession = async <T>(work: (client: PoolClient) => Promise<T>): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await tenancyService.openJobPlatformSession(client);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
  const counts = { checked: 0, connected: 0, failed: 0 };
  for (const partnerId of await inPlatformSession(repo.dueForCheck)) {
    try {
      const connected = await inPlatformSession(async (client) => {
        const row = await repo.find(client, partnerId, true);
        return row ? runCheck(client, row, true) : false;
      });
      counts.checked += 1;
      if (connected) counts.connected += 1;
    } catch (error) {
      counts.failed += 1;
      console.error(`partner-domains: check for partner ${partnerId} failed: ${error instanceof Error ? error.name : 'error'}`);
    }
  }
  return counts;
}
