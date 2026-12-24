import { z } from 'zod';

import { listQuery, paginated } from '../pagination.js';
import { normalizeReferralCode, REFERRAL_CODE_PATTERN } from '../subscriptions/referrals.js';
import { VALIDATION_CODES as V } from '../validation-codes.js';

/**
 * T-5002: demo requests from the public website (Q-WEB-03 A). The first contract is public and unauthenticated; the rest
 * are for platform staff. The form asks for the least that lets someone reply: a name, an email and who they are.
 */
export const websiteLeadAudience = z.enum(['business', 'accountant', 'partner']);
export type WebsiteLeadAudience = z.infer<typeof websiteLeadAudience>;

export const websiteLeadStatus = z.enum(['new', 'contacted', 'closed']);
export type WebsiteLeadStatus = z.infer<typeof websiteLeadStatus>;

/** The consent wording a visitor agreed to. Change it whenever `contact:form.consent` changes meaning on the website. */
export const WEBSITE_LEAD_CONSENT_VERSION = '2026-12';

/** How long a request is kept before it is deleted for good. The website's privacy page states the same number. */
export const WEBSITE_LEAD_RETENTION_MONTHS = 12;

/** An empty optional field from a form means "not given". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, V.TOO_LONG)
    .transform((s) => (s === '' ? undefined : s))
    .optional();

export const websiteLeadCreate = z
  .object({
    name: z.string().trim().min(1, V.REQUIRED).max(120, V.TOO_LONG),
    email: z.string().trim().min(1, V.REQUIRED).max(254, V.TOO_LONG).email(V.EMAIL_INVALID),
    phone: z
      .string()
      .trim()
      .regex(/^(\+?[0-9][0-9 -]{6,18})?$/, V.PHONE_INVALID)
      .transform((s) => (s === '' ? undefined : s))
      .optional(),
    organisation: optionalText(160),
    audience: websiteLeadAudience,
    message: optionalText(2000),
    locale: z.enum(['en', 'hi']).default('en'),
    /** From the link a customer shared. A code that is not one is dropped: it must never stop somebody asking for a demo. */
    referralCode: z
      .string()
      .max(200)
      .transform((s) => (REFERRAL_CODE_PATTERN.test(normalizeReferralCode(s)) ? normalizeReferralCode(s) : undefined))
      .optional(),
    consent: z.literal(true, { errorMap: () => ({ message: V.REQUIRED }) }),
    consentVersion: z.string().trim().min(1).max(20),
    /** A field people never see. A script that fills every field fills this one too, and the request is dropped. */
    website: z.string().max(500).optional(),
  })
  .strict();
export type WebsiteLeadCreateInput = z.input<typeof websiteLeadCreate>;
export type WebsiteLeadCreate = z.infer<typeof websiteLeadCreate>;

/** Says only that the request arrived. No id: the public side never refers to a request again. */
export const websiteLeadAccepted = z.object({ received: z.literal(true) });
export type WebsiteLeadAccepted = z.infer<typeof websiteLeadAccepted>;

export const websiteLead = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  organisation: z.string().nullable(),
  audience: websiteLeadAudience,
  message: z.string().nullable(),
  referralCode: z.string().nullable(),
  locale: z.string(),
  status: websiteLeadStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
  /** The day this request is deleted automatically. */
  deleteAfter: z.string(),
});
export type WebsiteLead = z.infer<typeof websiteLead>;

export const websiteLeadListQuery = listQuery.omit({ sort: true }).extend({ status: websiteLeadStatus.optional() });
export type WebsiteLeadListQuery = z.infer<typeof websiteLeadListQuery>;

export const websiteLeadListResponse = paginated(websiteLead);
export type WebsiteLeadListResponse = z.infer<typeof websiteLeadListResponse>;

export const websiteLeadParams = z.object({ id: z.string().uuid(V.UUID_INVALID) });
export const websiteLeadStatusUpdate = z.object({ status: websiteLeadStatus }).strict();
export type WebsiteLeadStatusUpdate = z.infer<typeof websiteLeadStatusUpdate>;
