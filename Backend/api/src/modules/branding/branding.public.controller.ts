import type { BrandAssetKind, DomainCheckQuery, PublicAssetQuery, PublicBrandQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import type { PoolClient } from 'pg';

import { normalizeHost, resolveBrandForHost } from './branding.resolve.js';
import * as service from './branding.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { env } from '../../config/env.js';
import { pool } from '../../db/client.js';
import { resolveStorageKey } from '../../lib/file-storage.js';

/**
 * T-2302: the PUBLIC brand calls. No `request.pg` exists here, so each read runs in its own short transaction. Brands
 * are readable by everyone (RLS `USING (true)`) and partners carry no RLS, so no session variables are set: no user,
 * no scope. Nothing tenant-private is selected (T-2302 D6).
 */
async function readOnly<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function getBrand(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { host } = request.query as PublicBrandQuery;
  const payload = await readOnly((client) => service.getPublicBrand(client, host));
  const etag = `"${payload.brandId}-${payload.version}"`;
  void reply.header('Cache-Control', 'public, max-age=60').header('ETag', etag).header('Vary', 'Origin');
  if (matchesEtag(request.headers['if-none-match'], etag)) {
    await reply.status(HTTP_STATUS.NOT_MODIFIED).send();
    return;
  }
  await reply.status(HTTP_STATUS.OK).send(payload);
}

/** T-5601: 204 when this host is the platform's own or belongs to an active partner, else 404. The web server then may ask for a certificate for it. */
export async function checkDomain(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { domain } = request.query as DomainCheckQuery;
  const ours = [new URL(env.WEB_APP_URL).hostname, normalizeHost(env.PLATFORM_BASE_DOMAIN)].includes(normalizeHost(domain));
  if (!ours && (await readOnly((client) => resolveBrandForHost(client, domain))).source !== 'host') throw new AppError('BRAND_DOMAIN_NOT_SET');
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

function matchesEtag(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((candidate) => candidate.trim().replace(/^W\//, '') === etag);
}

export function assetHandler(kind: BrandAssetKind) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const { id } = request.params as { id: string };
    const { v } = request.query as PublicAssetQuery;
    const asset = await readOnly((client) => service.getPublicAsset(client, id, kind));
    let path: string;
    try {
      path = resolveStorageKey(asset.storageKey);
    } catch {
      throw new AppError('BRAND_NOT_FOUND');
    }
    // `v` is the sha prefix the URL was minted with: a match means this exact file, so it may be cached for good.
    const current = v !== undefined && v.length >= 6 && asset.sha256.startsWith(v);
    void reply
      .header('Content-Type', asset.contentType)
      .header('Cache-Control', current ? 'public, max-age=31536000, immutable' : 'public, max-age=60')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', 'inline')
      // Helmet's default is same-origin; the portals load the logo from another origin.
      .header('Cross-Origin-Resource-Policy', 'cross-origin');
    await reply.status(HTTP_STATUS.OK).send(createReadStream(path));
  };
}
