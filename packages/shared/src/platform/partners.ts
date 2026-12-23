import { z } from 'zod';

import { listQuery, paginated } from '../pagination.js';
import { createInvitationBody } from '../users/invitations.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * M44: partner firms. A partner is the white-label account (brand, web address, people); its CA firm does the
 * clients' books. Onboarding creates both together and invites the owner to both.
 */

/** The partner's sub-domain label: lower-case letters, digits and inner hyphens, at most 63 characters (DNS). */
export const partnerSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, VALIDATION_CODES.FORMAT_INVALID);

export const partnerStatus = z.enum(['active', 'suspended', 'closed']);
export type PartnerStatus = z.infer<typeof partnerStatus>;

const partnerBrandRef = z.object({ id: z.string().uuid(), name: z.string(), logoUrl: z.string(), primaryLight: z.string() });

export const partnerSummary = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  /** The address the partner's clients open. */
  portalUrl: z.string(),
  status: partnerStatus,
  firmCount: z.number().int(),
  /** Active companies only: what the per-client price counts (Q-PLAN-03 A). */
  activeClientCount: z.number().int(),
  brand: partnerBrandRef.nullable(),
  createdAt: z.string(),
});
export type PartnerSummary = z.infer<typeof partnerSummary>;

/** Sort fields: `name` (default), `slug`, `status`, `createdAt`. */
export const partnerSummaryQuery = listQuery;
export type PartnerSummaryQuery = z.infer<typeof partnerSummaryQuery>;

export const partnerSummaryList = paginated(partnerSummary).extend({
  /** Whether this caller may onboard: they must hold every permission the new owner will get. */
  canOnboard: z.boolean(),
});
export type PartnerSummaryList = z.infer<typeof partnerSummaryList>;

export const partnerDetail = partnerSummary.extend({
  closedClientCount: z.number().int(),
  firms: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      registrationNumber: z.string().nullable(),
      status: partnerStatus,
      activeClientCount: z.number().int(),
    }),
  ),
  setup: z.object({
    ownerJoined: z.boolean(),
    /** The brand was edited since it was copied from the platform's. */
    brandCustomised: z.boolean(),
    hasClients: z.boolean(),
  }),
  canChangeStatus: z.boolean(),
});
export type PartnerDetail = z.infer<typeof partnerDetail>;

export const partnerDetailParams = z.object({ partnerId: z.string().uuid() });

export const partnerSlugCheckQuery = z.object({ slug: partnerSlug });
export const partnerSlugCheck = z.object({ slug: z.string(), available: z.boolean(), portalUrl: z.string() });
export type PartnerSlugCheck = z.infer<typeof partnerSlugCheck>;

/** `POST /admin/partners/onboard`: all of it is created, or none of it. */
export const onboardPartnerBody = z.object({
  name: z.string().trim().min(1).max(200),
  registrationNumber: z.string().trim().min(1).max(50).optional(),
  slug: partnerSlug,
  /** The product name the partner's clients see. Colours and logo are edited afterwards, on the brand page. */
  brandName: z.string().trim().min(1).max(200),
  owner: createInvitationBody.omit({ roleIds: true }),
  /** What the partner pays the platform. Left out: no plan yet, so nothing is limited or billed. */
  plan: z.object({ planId: z.string().uuid(), start: z.enum(['trial', 'bill_now']) }).optional(),
});
export type OnboardPartnerBody = z.infer<typeof onboardPartnerBody>;

export const onboardPartnerResult = z.object({
  partnerId: z.string().uuid(),
  caFirmId: z.string().uuid(),
  brandId: z.string().uuid(),
  invitationId: z.string().uuid(),
  portalUrl: z.string(),
  ownerEmail: z.string(),
});
export type OnboardPartnerResult = z.infer<typeof onboardPartnerResult>;

// ------------------------------------------------------- adding many clients at once

export const BULK_CLIENTS_MAX = 100;

const loose = z.string().trim().max(300).default('');

/** `POST /ca-firms/:firmId/clients/bulk`. Rows arrive as typed; problems come back per row, not as a 400. */
export const bulkClientsBody = z.object({
  /** true: only check the rows. false: create every client, or none when any row has a problem. */
  dryRun: z.boolean(),
  rows: z
    .array(z.object({ name: loose, legalName: loose, gstin: loose, pan: loose, stateCode: loose }))
    .min(1)
    .max(BULK_CLIENTS_MAX),
});
export type BulkClientsBody = z.infer<typeof bulkClientsBody>;

export const bulkClientField = z.enum(['name', 'legalName', 'gstin', 'pan', 'stateCode']);
export const bulkClientsResult = z.object({
  created: z.number().int(),
  rows: z.array(
    z.object({
      /** 0-based position in the request. */
      index: z.number().int(),
      name: z.string(),
      gstin: z.string().nullable(),
      pan: z.string().nullable(),
      stateCode: z.string().nullable(),
      issues: z.array(z.object({ field: bulkClientField, code: z.string() })),
    }),
  ),
});
export type BulkClientsResult = z.infer<typeof bulkClientsResult>;
