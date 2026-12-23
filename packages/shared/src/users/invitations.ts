import { z } from 'zod';

import { localeCode, phoneNumber } from './index.js';
import { listQuery, paginated } from '../pagination.js';

/**
 * T-0703 — invitations: invite by email, accept with a password. The API validates
 * and serialises with these; the web (T-0705) parses with the same schemas.
 *
 * The token is never part of any response and never travels in a URL the server
 * sees: the e-mailed link carries it in the fragment, and the web posts it in a
 * body to the two public calls below.
 */

/** The password policy shared by change-password and invitation acceptance (new accounts). */
export const passwordPolicy = z.string().min(10, 'Password must be at least 10 characters.').max(200);

/** `expired` is derived (a pending invitation past its expiry), never stored. */
export const invitationStatus = z.enum(['pending', 'expired', 'accepted', 'revoked']);
export type InvitationStatus = z.infer<typeof invitationStatus>;

export const invitationRole = z.object({ roleId: z.string().uuid(), slug: z.string(), name: z.string() });

export const invitation = z.object({
  id: z.string().uuid(),
  /** `platform` (the platform's own staff) has no scope id. */
  scopeType: z.enum(['company', 'ca_firm', 'partner', 'platform']),
  scopeId: z.string().uuid().nullable(),
  scopeName: z.string(),
  email: z.string(),
  fullName: z.string(),
  phone: z.string(),
  roles: z.array(invitationRole),
  locale: localeCode.nullable(),
  status: invitationStatus,
  expiresAt: z.string(),
  sendCount: z.number().int(),
  lastSentAt: z.string(),
  invitedBy: z.object({ userId: z.string().uuid(), fullName: z.string() }),
  acceptedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
});
export type Invitation = z.infer<typeof invitation>;
export const invitationList = paginated(invitation);

const roleIdList = z
  .array(z.string().uuid())
  .min(1)
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'roleIds must be unique' });

/** `POST …/invitations`. The mobile number is required (PRD §4.1) and is stored only on a newly created account. */
export const createInvitationBody = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(1).max(120),
  phone: phoneNumber,
  roleIds: roleIdList,
  locale: localeCode.optional(),
});
export type CreateInvitationBody = z.infer<typeof createInvitationBody>;

export const invitationListQuery = listQuery.extend({
  /** `pending` includes expired ones. */
  status: z.enum(['pending', 'accepted', 'revoked', 'all']).default('pending'),
});
export type InvitationListQuery = z.infer<typeof invitationListQuery>;

export const companyInvitationParams = z.object({ id: z.string().uuid() });
export const companyInvitationIdParams = z.object({ id: z.string().uuid(), invitationId: z.string().uuid() });
export const caFirmInvitationParams = z.object({ firmId: z.string().uuid() });
export const caFirmInvitationIdParams = z.object({ firmId: z.string().uuid(), invitationId: z.string().uuid() });

export const partnerInvitationParams = z.object({ partnerId: z.string().uuid() });
export const partnerInvitationIdParams = z.object({ partnerId: z.string().uuid(), invitationId: z.string().uuid() });
export const platformInvitationIdParams = z.object({ invitationId: z.string().uuid() });

// ------------------------------------------------------------- public calls

/** Any non-empty string: an unknown, malformed, expired or used token is the same `USERS_INVITATION_INVALID`. */
const invitationToken = z.string().min(1).max(512);

export const lookupInvitationBody = z.object({ token: invitationToken });
export type LookupInvitationBody = z.infer<typeof lookupInvitationBody>;

export const lookupInvitationResponse = z.object({
  scopeType: z.enum(['company', 'ca_firm', 'partner', 'platform']),
  scopeName: z.string(),
  inviterName: z.string(),
  email: z.string(),
  fullName: z.string(),
  roles: z.array(z.object({ slug: z.string(), name: z.string() })),
  accountExists: z.boolean(),
  mfaRequired: z.boolean(),
  expiresAt: z.string(),
});
export type LookupInvitationResponse = z.infer<typeof lookupInvitationResponse>;

/**
 * `password` is the NEW password for a new account (policy enforced) and the
 * EXISTING account's current password otherwise. `fullName` applies to a new
 * account only; `mfaCode` to an account with MFA only.
 */
export const acceptInvitationBody = z.object({
  token: invitationToken,
  password: passwordPolicy,
  fullName: z.string().trim().min(1).max(120).optional(),
  mfaCode: z.string().trim().min(1).max(32).optional(),
});
export type AcceptInvitationBody = z.infer<typeof acceptInvitationBody>;
