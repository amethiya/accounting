import type { BrandAssetKind, PublicBrand } from '@books/shared';
import { assertBrand, type Brand } from '@books/theme/core';
import type { PoolClient } from 'pg';

import { publicAssetPath } from './branding.assets.js';
import { poweredBy, type PoweredBy } from './branding.powered-by.js';
import * as repo from './branding.repository.js';
import { resolveBrandForHost, resolveBrandForScope, type ResolvedBrand } from './branding.resolve.js';
import { AppError } from '../../common/errors.js';

/**
 * T-1307 D3 / T-2302 D3: brand resolution for server-rendered output (emails, PDFs). The brand of the company's partner,
 * else the platform default, else an error (the seed has not run): there is never a hard-coded fallback (HANDOFF section 9.6).
 */
export interface DocumentBrand {
  name: string;
  /** The light set only: documents do not use dark mode. */
  colors: Brand['colors'];
  radius: string;
  fontFamily: string;
  /** T-2302: the stored logo value (a portal asset path or the public `/api/v1/public/brands/...` path), not an absolute URL. */
  logoUrl: string;
  pdfFooter: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  emailSenderName: string | null;
  emailFooter: string | null;
  poweredBy: PoweredBy;
  partnerSlug: string | null;
}

function tokensOf(row: repo.BrandRow): Brand {
  assertBrand(row.brand, `brands:${row.id}`);
  return row.brand;
}

function toDocumentBrand({ row, platformDefault }: ResolvedBrand): DocumentBrand {
  const brand = tokensOf(row);
  return {
    name: brand.name,
    colors: brand.colors,
    radius: brand.radius,
    fontFamily: brand.fontFamily,
    logoUrl: brand.logo,
    pdfFooter: row.pdfFooter,
    supportEmail: row.supportEmail,
    supportPhone: row.supportPhone,
    emailSenderName: row.emailSenderName,
    emailFooter: row.emailFooter,
    poweredBy: poweredBy(row, { name: platformDefault.name }),
    partnerSlug: row.partnerSlug,
  };
}

export async function getDocumentBrand(client: PoolClient, companyId: string): Promise<DocumentBrand> {
  return toDocumentBrand(await resolveBrandForScope(client, 'company', companyId));
}

/** T-2302 D3: the same for a firm, partner or platform scope (null id for platform). */
export async function getScopeBrand(client: PoolClient, scopeType: 'platform' | 'partner' | 'ca_firm' | 'company', scopeId: string | null): Promise<DocumentBrand> {
  return toDocumentBrand(await resolveBrandForScope(client, scopeType, scopeId));
}

/** T-2302 D6: what a login page needs for `host`. No partner id, footers, sender names or audit fields. */
export async function getPublicBrand(client: PoolClient, host: string): Promise<PublicBrand> {
  const resolved = await resolveBrandForHost(client, host);
  const { row, platformDefault, source } = resolved;
  return {
    brandId: row.id,
    version: row.version,
    source,
    partnerSlug: source === 'host' ? row.partnerSlug : null,
    brand: tokensOf(row) as PublicBrand['brand'],
    faviconUrl: row.faviconFileKey && row.faviconSha256 ? publicAssetPath(row.id, 'favicon', row.faviconSha256) : null,
    support: { email: row.supportEmail, phone: row.supportPhone, url: row.supportUrl },
    poweredBy: poweredBy(row, { name: platformDefault.name }),
  };
}

export interface PublicAsset {
  storageKey: string;
  contentType: string;
  sha256: string;
}

/** T-2302: the stored file behind a brand's logo or favicon. Unknown, archived or no upload all read as BRAND_NOT_FOUND. */
export async function getPublicAsset(client: PoolClient, brandId: string, kind: BrandAssetKind): Promise<PublicAsset> {
  const row = await repo.findById(client, brandId);
  const key = row && row.status === 'active' ? (kind === 'logo' ? row.logoFileKey : row.faviconFileKey) : null;
  const contentType = kind === 'logo' ? row?.logoContentType : row?.faviconContentType;
  const sha256 = kind === 'logo' ? row?.logoSha256 : row?.faviconSha256;
  if (!key || !contentType || !sha256) throw new AppError('BRAND_NOT_FOUND');
  return { storageKey: key, contentType, sha256 };
}
