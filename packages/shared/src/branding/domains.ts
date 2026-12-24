import { z } from 'zod';

import { publicBrand } from './public.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-5601: a partner's own web address, such as `books.sharma.in`. The partner adds two DNS records where they bought
 * the domain; once both are found the address is connected and carries the partner's brand.
 */
const HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** What people paste (`https://Books.Sharma.in/`) as a bare host name. */
export function hostnameOf(typed: string): string {
  return typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#:].*$/, '')
    .replace(/\.+$/, '');
}

export const partnerHostname = z.string().max(300).transform(hostnameOf).pipe(z.string().regex(HOSTNAME, VALIDATION_CODES.FORMAT_INVALID));

/** The TXT record that proves the domain is theirs. It names no product: the partner's own staff read it. */
export const DOMAIN_PROOF_LABEL = '_app-verify';

export const partnerDomainParams = z.object({ partnerId: z.string().uuid() });
export const setPartnerDomainBody = z.object({ hostname: partnerHostname });
export type SetPartnerDomainBody = z.input<typeof setPartnerDomainBody>;

/** `problem`: still in use, but a record was missing at the last check. After three days in a row it stops being used. */
export const partnerDomainStatus = z.enum(['waiting', 'connected', 'problem']);
export type PartnerDomainStatus = z.infer<typeof partnerDomainStatus>;

export const partnerDomainView = z.object({
  /** The address that always works: `<slug>.<platform domain>`. */
  defaultUrl: z.string(),
  /** False until the platform has a public address that a domain can point to. */
  hostingReady: z.boolean(),
  domain: z
    .object({
      hostname: z.string(),
      url: z.string(),
      status: partnerDomainStatus,
      records: z.array(z.object({ purpose: z.enum(['route', 'owner']), type: z.enum(['CNAME', 'TXT']), name: z.string(), value: z.string(), found: z.boolean() })),
      lastCheckedAt: z.string().nullable(),
      connectedAt: z.string().nullable(),
    })
    .nullable(),
});
export type PartnerDomainView = z.infer<typeof partnerDomainView>;

/** `GET /public/brand/domain-check`: the web server asks before it gets a certificate for a host. */
export const domainCheckQuery = z.object({ domain: z.string().trim().min(1).max(253) });
export type DomainCheckQuery = z.infer<typeof domainCheckQuery>;

/** `GET /branding/current`: the brand of the firm or company the caller is working in, and that brand's own address. */
export const currentBrand = publicBrand.extend({ appUrl: z.string() });
export type CurrentBrand = z.infer<typeof currentBrand>;
