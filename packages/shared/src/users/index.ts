import { z } from 'zod';

import { isoDay } from '../module-common/index.js';
import { listQuery, paginated } from '../pagination.js';

/**
 * T-0702 — members and roles: the contract for company users, firm staff, role
 * changes, deactivation, and the user's own profile. The API validates and
 * serialises with these; the web (T-0705) parses with the same schemas.
 *
 * Additive only. `firmMember` / `FirmMember` in `practice` is the T-0601 shape
 * and is untouched: `caFirmMember` below is its superset (D8).
 */

/** The languages a user can store. The web's SUPPORTED_LOCALES re-points here in T-0705. */
export const localeCode = z.enum(['en', 'hi']);
export type LocaleCode = z.infer<typeof localeCode>;

export const memberStatus = z.enum(['active', 'deactivated']);
export type MemberStatus = z.infer<typeof memberStatus>;

export const accountStatus = z.enum(['invited', 'active', 'suspended', 'disabled']);

export const memberRole = z.object({
  assignmentId: z.string().uuid(),
  roleId: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
});
export type MemberRole = z.infer<typeof memberRole>;

export const previousRole = z.object({ roleId: z.string().uuid(), slug: z.string(), name: z.string() });
export type PreviousRole = z.infer<typeof previousRole>;

export const member = z.object({
  userId: z.string().uuid(),
  fullName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  accountStatus: accountStatus,
  memberStatus,
  roles: z.array(memberRole),
  previousRoles: z.array(previousRole),
  joinedAt: z.string(),
  deactivatedAt: z.string().nullable(),
  deactivatedBy: z.object({ userId: z.string().uuid(), fullName: z.string() }).nullable(),
  isSelf: z.boolean(),
});
export type Member = z.infer<typeof member>;
export const memberList = paginated(member);

/** A firm member adds `firmWide` (T-0601 D3: holds `company.create` at the firm). */
export const caFirmMember = member.extend({ firmWide: z.boolean() });
export type CaFirmMember = z.infer<typeof caFirmMember>;
export const caFirmMemberList = paginated(caFirmMember);

export const assignableRole = z.object({
  roleId: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  isSystem: z.boolean(),
  assignable: z.boolean(),
  /** `NOT_OFFERED`: the company's partner does not offer this role (M48). */
  reason: z.enum(['EXCEEDS_GRANTOR', 'NOT_OFFERED']).optional(),
});
export type AssignableRole = z.infer<typeof assignableRole>;
export const assignableRoleList = z.array(assignableRole);

export const memberListQuery = listQuery.extend({
  status: z.enum(['active', 'deactivated', 'all']).default('active'),
});
export type MemberListQuery = z.infer<typeof memberListQuery>;

/**
 * T-6507: when the people here signed in, from what, and how it ended; and the tries that failed. A person who works in
 * several companies has one sign-in for all of them, so only what happened while they belonged here is shown.
 */
export const SIGN_IN_RESULTS = ['signed_in', 'failed'] as const;
export const SIGN_IN_FAILURES = ['bad_password', 'bad_mfa', 'locked'] as const;
export const SIGN_IN_ENDS = ['logout', 'superseded', 'password_change', 'mfa_reset', 'admin', 'expired'] as const;
export const signInQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  userId: z.string().uuid().optional(),
  result: z.enum(SIGN_IN_RESULTS).optional(),
  dateFrom: isoDay.optional(),
  dateTo: isoDay.optional(),
});
export type SignInQuery = z.infer<typeof signInQuery>;
export const signInItem = z.object({
  id: z.string(),
  user: z.object({ id: z.string().uuid(), name: z.string(), login: z.string() }),
  at: z.string(),
  result: z.enum(SIGN_IN_RESULTS),
  failure: z.enum(SIGN_IN_FAILURES).nullable(),
  device: z.string().nullable(),
  ipAddress: z.string().nullable(),
  /** Null for a failed try, and while the person is still signed in. */
  endedAt: z.string().nullable(),
  end: z.enum(SIGN_IN_ENDS).nullable(),
});
export type SignInItem = z.infer<typeof signInItem>;
export const signInList = paginated(signInItem);

export const companyMemberParams = z.object({ id: z.string().uuid() });
export const companyMemberUserParams = z.object({ id: z.string().uuid(), userId: z.string().uuid() });
export const caFirmMemberParams = z.object({ firmId: z.string().uuid() });
export const caFirmMemberUserParams = z.object({ firmId: z.string().uuid(), userId: z.string().uuid() });

export const partnerMemberParams = z.object({ partnerId: z.string().uuid() });
export const partnerMemberUserParams = z.object({ partnerId: z.string().uuid(), userId: z.string().uuid() });
/** The platform's own staff: there is one platform, so the path names no scope. */
export const platformMemberUserParams = z.object({ userId: z.string().uuid() });

const roleIdList = z.array(z.string().uuid()).min(1).max(10);
const unique = (ids: string[]) => new Set(ids).size === ids.length;

/** `PUT …/members/:userId/roles` — replaces the active set. */
export const setMemberRolesBody = z.object({
  roleIds: roleIdList.refine(unique, { message: 'roleIds must be unique' }),
});
export type SetMemberRolesBody = z.infer<typeof setMemberRolesBody>;

/** `POST …/members/:userId/reactivate` — defaults to the roles held before deactivation. */
export const reactivateMemberBody = z.object({
  roleIds: roleIdList.refine(unique, { message: 'roleIds must be unique' }).optional(),
});
export type ReactivateMemberBody = z.infer<typeof reactivateMemberBody>;

export const reactivatedMember = member.extend({ skippedRoleIds: z.array(z.string().uuid()) });
export const reactivatedCaFirmMember = caFirmMember.extend({ skippedRoleIds: z.array(z.string().uuid()) });

// ---------------------------------------------------------------- /me/profile

export const phoneNumber = z.string().regex(/^\+?[0-9]{10,15}$/);

export const profile = z.object({
  id: z.string().uuid(),
  email: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  locale: localeCode.nullable(),
  mfaEnabled: z.boolean(),
});
export type Profile = z.infer<typeof profile>;

export const updateProfileBody = z
  .object({
    fullName: z.string().trim().min(1).max(120).optional(),
    phone: phoneNumber.nullable().optional(),
    locale: localeCode.nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'At least one field is required' });
export type UpdateProfileBody = z.infer<typeof updateProfileBody>;
