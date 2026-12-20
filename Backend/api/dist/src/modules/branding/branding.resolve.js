import * as repo from './branding.repository.js';
import { env } from '../../config/env.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
const LABEL = /^[a-z0-9-]{1,63}$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
/** Lower-case, drop a port and a trailing dot. IPv6 literals (`[::1]:80`) are returned as-is and never match a partner. */
export function normalizeHost(raw) {
    let host = raw.trim().toLowerCase();
    if (host.startsWith('['))
        return host;
    const colon = host.lastIndexOf(':');
    if (colon !== -1)
        host = host.slice(0, colon);
    return host.replace(/\.+$/, '');
}
/** The partner sub-domain label of `host`, or null for the base domain, `www`, an IP, empty or any other host. */
export function partnerLabelOf(host, baseDomain = env.PLATFORM_BASE_DOMAIN) {
    const base = normalizeHost(baseDomain);
    if (host === '' || host === base || host === `www.${base}` || IPV4.test(host) || host.startsWith('['))
        return null;
    const suffix = `.${base}`;
    if (!host.endsWith(suffix))
        return null;
    const label = host.slice(0, -suffix.length);
    return LABEL.test(label) ? label : null;
}
async function platformDefaultOf(client) {
    const row = await repo.findPlatformDefault(client);
    if (!row)
        throw new Error('No brand is available: the platform default brand is missing. Run "pnpm db:seed".');
    return row;
}
async function activePartnerBrand(client, partnerId) {
    const row = await repo.findByPartnerId(client, partnerId);
    return row && row.status === 'active' ? row : null;
}
export async function resolveBrandForHost(client, rawHost) {
    const platformDefault = await platformDefaultOf(client);
    const label = partnerLabelOf(normalizeHost(rawHost));
    const partnerId = label ? await tenancyService.findActivePartnerIdBySlug(client, label) : null;
    const row = partnerId ? await activePartnerBrand(client, partnerId) : null;
    return row ? { row, platformDefault, source: 'host' } : { row: platformDefault, platformDefault, source: 'default' };
}
export async function resolveBrandForScope(client, scopeType, scopeId) {
    const platformDefault = await platformDefaultOf(client);
    let partnerId = null;
    if (scopeId) {
        if (scopeType === 'company')
            partnerId = await tenancyService.getCompanyPartnerId(client, scopeId);
        else if (scopeType === 'ca_firm')
            partnerId = await tenancyService.getCaFirmPartnerId(client, scopeId);
        else if (scopeType === 'partner')
            partnerId = scopeId;
    }
    const row = partnerId ? await activePartnerBrand(client, partnerId) : null;
    return row ? { row, platformDefault, source: 'host' } : { row: platformDefault, platformDefault, source: 'default' };
}
//# sourceMappingURL=branding.resolve.js.map