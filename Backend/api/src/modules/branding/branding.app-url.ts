import { env } from '../../config/env.js';

/** Where a partner's people open the app. `customHost` is the partner's own connected address (T-5601), if any. */
export interface BrandAddress {
  partnerSlug: string | null;
  customHost: string | null;
}

/**
 * T-2303 D4 (Q-WL-01 A): a link into the web app that lands on the partner's own address. The partner's connected domain
 * wins; else its sub-domain, which applies only when the base URL host is exactly PLATFORM_BASE_DOMAIN. No partner, or
 * any other base host, returns the URL unchanged.
 */
export function brandedAppUrl(baseUrl: string, { partnerSlug, customHost }: BrandAddress, baseDomain: string = env.PLATFORM_BASE_DOMAIN): string {
  if (!partnerSlug && !customHost) return baseUrl;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return baseUrl;
  }
  if (customHost) url.hostname = customHost;
  else if (url.hostname.toLowerCase() === baseDomain.trim().toLowerCase()) url.hostname = `${partnerSlug}.${url.hostname}`;
  else return baseUrl;
  return url.toString().replace(/\/+$/, '');
}

/** The web app's address for this brand, without a trailing slash. */
export const appUrlOf = (address: BrandAddress): string => brandedAppUrl(env.WEB_APP_URL.replace(/\/+$/, ''), address);
