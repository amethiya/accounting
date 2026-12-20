import type { BrandAssetKind, PublicBrand } from '@books/shared';
import { type Brand } from '@books/theme/core';
import type { PoolClient } from 'pg';
import { type PoweredBy } from './branding.powered-by.js';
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
export declare function getDocumentBrand(client: PoolClient, companyId: string): Promise<DocumentBrand>;
/** T-2302 D3: the same for a firm, partner or platform scope (null id for platform). */
export declare function getScopeBrand(client: PoolClient, scopeType: 'platform' | 'partner' | 'ca_firm' | 'company', scopeId: string | null): Promise<DocumentBrand>;
/** T-2302 D6: what a login page needs for `host`. No partner id, footers, sender names or audit fields. */
export declare function getPublicBrand(client: PoolClient, host: string): Promise<PublicBrand>;
export interface PublicAsset {
    storageKey: string;
    contentType: string;
    sha256: string;
}
/** T-2302: the stored file behind a brand's logo or favicon. Unknown, archived or no upload all read as BRAND_NOT_FOUND. */
export declare function getPublicAsset(client: PoolClient, brandId: string, kind: BrandAssetKind): Promise<PublicAsset>;
