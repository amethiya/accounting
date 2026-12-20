import { env } from '../../config/env.js';
/**
 * T-2303 D4 (Q-WL-01 A): a link into the web app that lands on the partner's own sub-domain. Applies only to a partner
 * brand when the base URL host is exactly PLATFORM_BASE_DOMAIN; anything else (custom domain, other host, no partner)
 * is returned unchanged. Custom domains plug in here later.
 */
export function brandedAppUrl(baseUrl, partnerSlug, baseDomain = env.PLATFORM_BASE_DOMAIN) {
    if (!partnerSlug)
        return baseUrl;
    let url;
    try {
        url = new URL(baseUrl);
    }
    catch {
        return baseUrl;
    }
    if (url.hostname.toLowerCase() !== baseDomain.trim().toLowerCase())
        return baseUrl;
    url.hostname = `${partnerSlug}.${url.hostname}`;
    return url.toString().replace(/\/+$/, '');
}
//# sourceMappingURL=branding.app-url.js.map