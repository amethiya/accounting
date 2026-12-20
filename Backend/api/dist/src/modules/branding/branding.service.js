import { assertBrand } from '@books/theme/core';
import { publicAssetPath } from './branding.assets.js';
import { poweredBy } from './branding.powered-by.js';
import * as repo from './branding.repository.js';
import { resolveBrandForHost, resolveBrandForScope } from './branding.resolve.js';
import { AppError } from '../../common/errors.js';
function tokensOf(row) {
    assertBrand(row.brand, `brands:${row.id}`);
    return row.brand;
}
function toDocumentBrand({ row, platformDefault }) {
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
export async function getDocumentBrand(client, companyId) {
    return toDocumentBrand(await resolveBrandForScope(client, 'company', companyId));
}
/** T-2302 D3: the same for a firm, partner or platform scope (null id for platform). */
export async function getScopeBrand(client, scopeType, scopeId) {
    return toDocumentBrand(await resolveBrandForScope(client, scopeType, scopeId));
}
/** T-2302 D6: what a login page needs for `host`. No partner id, footers, sender names or audit fields. */
export async function getPublicBrand(client, host) {
    const resolved = await resolveBrandForHost(client, host);
    const { row, platformDefault, source } = resolved;
    return {
        brandId: row.id,
        version: row.version,
        source,
        partnerSlug: source === 'host' ? row.partnerSlug : null,
        brand: tokensOf(row),
        faviconUrl: row.faviconFileKey && row.faviconSha256 ? publicAssetPath(row.id, 'favicon', row.faviconSha256) : null,
        support: { email: row.supportEmail, phone: row.supportPhone, url: row.supportUrl },
        poweredBy: poweredBy(row, { name: platformDefault.name }),
    };
}
/** T-2302: the stored file behind a brand's logo or favicon. Unknown, archived or no upload all read as BRAND_NOT_FOUND. */
export async function getPublicAsset(client, brandId, kind) {
    const row = await repo.findById(client, brandId);
    const key = row && row.status === 'active' ? (kind === 'logo' ? row.logoFileKey : row.faviconFileKey) : null;
    const contentType = kind === 'logo' ? row?.logoContentType : row?.faviconContentType;
    const sha256 = kind === 'logo' ? row?.logoSha256 : row?.faviconSha256;
    if (!key || !contentType || !sha256)
        throw new AppError('BRAND_NOT_FOUND');
    return { storageKey: key, contentType, sha256 };
}
//# sourceMappingURL=branding.service.js.map