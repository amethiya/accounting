import { z } from 'zod';

import { partnerStatus } from './partners.js';
import { USAGE_AREAS } from './usage-areas.js';
import { listQuery, paginated } from '../pagination.js';
import { subscriptionState } from '../subscriptions/contracts.js';

/**
 * M46: what the platform's own people see about their customers. Who they are, which plan they have, how much they use
 * the app. Never a figure, a document or a name from anyone's books: that still needs the company's yes (support access).
 *
 * A part the caller may not see is `null`: plans and money need `plans.view`, people need `users.view`, activity `audit.view`.
 */
const count = z.number().int().nonnegative();
/** Rupees as text, never a float. */
const money = z.string();

/** A firm nobody has opened for this many days is `quiet`. */
export const FIRM_QUIET_DAYS = 14;

export const firmHealth = z.enum(['active', 'quiet', 'not_started', 'suspended']);
export type FirmHealth = z.infer<typeof firmHealth>;

const planRef = z.object({ subscriptionId: z.string().uuid(), planName: z.string(), state: subscriptionState });

export const adminFirm = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: partnerStatus,
  partner: z.object({ id: z.string().uuid(), name: z.string(), status: partnerStatus }).nullable(),
  /** The person who runs the firm; null without `users.view`, or before the invitation is accepted. */
  owner: z.object({ fullName: z.string(), email: z.string() }).nullable(),
  /** Businesses whose books the firm keeps now. */
  clientCount: count,
  teamCount: count,
  plan: planRef.nullable(),
  /** `YYYY-MM-DD`, Asia/Kolkata. */
  lastActiveOn: z.string().nullable(),
  health: firmHealth.nullable(),
  createdAt: z.string(),
});
export type AdminFirm = z.infer<typeof adminFirm>;

/** Sort fields: `name` (default), `clients`, `team`, `lastActive`, `createdAt`. */
export const adminFirmQuery = listQuery.extend({ health: firmHealth.optional() });
export type AdminFirmQuery = z.infer<typeof adminFirmQuery>;

/** What this caller may see, so the page can hide a column instead of showing it empty. */
const visible = z.object({ plans: z.boolean(), people: z.boolean(), activity: z.boolean() });

export const adminFirmList = paginated(adminFirm).extend({ visible });
export type AdminFirmList = z.infer<typeof adminFirmList>;

const areaUse = z.object({ area: z.enum(USAGE_AREAS), people: count, changes: count });

export const adminFirmDetail = adminFirm.extend({
  registrationNumber: z.string().nullable(),
  visible,
  /** The last 30 days, most used first; null without `audit.view`. */
  usage: z.array(areaUse).nullable(),
  pendingInvitations: count,
  canChangeStatus: z.boolean(),
});
export type AdminFirmDetail = z.infer<typeof adminFirmDetail>;
export const adminFirmParams = z.object({ firmId: z.string().uuid() });

// ------------------------------------------------------------------ businesses

export const adminBusiness = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: partnerStatus,
  city: z.string().nullable(),
  /** The accounting firm that keeps the books now; null = works on its own. */
  firm: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  userCount: count,
  plan: planRef.nullable(),
  createdAt: z.string(),
});
export type AdminBusiness = z.infer<typeof adminBusiness>;

/** Sort fields: `name` (default), `createdAt`. `firmId=none` = businesses without an accounting firm. */
export const adminBusinessQuery = listQuery.extend({ firmId: z.union([z.string().uuid(), z.literal('none')]).optional(), status: partnerStatus.optional() });
export type AdminBusinessQuery = z.infer<typeof adminBusinessQuery>;
export const adminBusinessList = paginated(adminBusiness).extend({ visible: visible.pick({ plans: true }) });
export type AdminBusinessList = z.infer<typeof adminBusinessList>;

// ----------------------------------------------------------------------- users

export const adminUserKind = z.enum(['platform', 'accountant', 'business', 'none']);
export type AdminUserKind = z.infer<typeof adminUserKind>;
export const adminUserState = z.enum(['active', 'invited', 'locked', 'suspended']);
export type AdminUserState = z.infer<typeof adminUserState>;

export const adminUserPlace = z.object({
  scopeType: z.enum(['platform', 'partner', 'ca_firm', 'company']),
  scopeId: z.string().uuid().nullable(),
  name: z.string().nullable(),
  roles: z.array(z.string()),
});

export const adminUser = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  kind: adminUserKind,
  state: adminUserState,
  mfaEnabled: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  /** Where the person works, at most 20; `placeCount` is the full number. */
  places: z.array(adminUserPlace),
  placeCount: count,
  /** Whether this caller may stop, allow, unlock or sign out this person. */
  canManage: z.boolean(),
});
export type AdminUser = z.infer<typeof adminUser>;

/** Sort fields: `name` (default), `lastLogin`, `createdAt`. */
export const adminUserQuery = listQuery.extend({ kind: adminUserKind.optional(), state: adminUserState.optional(), firmId: z.string().uuid().optional() });
export type AdminUserQuery = z.infer<typeof adminUserQuery>;
export const adminUserList = paginated(adminUser);
export type AdminUserList = z.infer<typeof adminUserList>;
export const adminUserParams = z.object({ userId: z.string().uuid() });

export const adminUserAction = z.enum(['suspend', 'restore', 'unlock', 'sign-out']);
export type AdminUserAction = z.infer<typeof adminUserAction>;

// ------------------------------------------------------------------------ home

export const adminAttentionKind = z.enum([
  'bills_overdue', 'trials_ending', 'trials_ended', 'firms_not_started', 'firms_quiet', 'invitations_expired', 'users_locked', 'website_requests', 'support_waiting',
]);
export type AdminAttentionKind = z.infer<typeof adminAttentionKind>;

export const adminHome = z.object({
  /** Only what this caller may see, and only what is not zero. */
  attention: z.array(z.object({ kind: adminAttentionKind, count })),
  /** What the platform earns; null without `plans.view`. Prices are before tax. */
  money: z
    .object({
      currency: z.string(),
      monthlyRevenue: money,
      payingCustomers: count,
      trials: count,
      overdueAmount: money,
      overdueBills: count,
      collectedThisMonth: money,
      /** Payments on the platform's bills in each of the last twelve months, oldest first; the last one is this month so far. */
      receivedByMonth: z.array(z.object({ month: z.string(), amount: money })),
      byPlan: z.array(z.object({ planId: z.string().uuid(), planName: z.string(), customers: count, monthlyRevenue: money })),
    })
    .nullable(),
  /** The accounting firms that saved the most in the last 30 days, counts only; null without `audit.view`. */
  busiestFirms: z.array(z.object({ id: z.string().uuid(), name: z.string(), changes: count })).nullable(),
});
export type AdminHome = z.infer<typeof adminHome>;

// ----------------------------------------------------------------------- usage

export const adminUsageQuery = z.object({
  days: z.enum(['7', '30', '90']).default('30'),
  audience: z.enum(['all', 'accountant', 'business']).default('accountant'),
});
export type AdminUsageQuery = z.infer<typeof adminUsageQuery>;

/** `broken`: errors on our side. `confusing`: many saves refused with a correction. `wanted`: people tried it and their plan lacks it. `falling`: fewer people than before. */
export const adminUsageHintKind = z.enum(['broken', 'slow', 'confusing', 'wanted', 'falling']);
export type AdminUsageHintKind = z.infer<typeof adminUsageHintKind>;

export const adminUsageView = z.object({
  days: z.number().int(),
  audience: z.enum(['all', 'accountant', 'business']),
  activePeople: count,
  previousActivePeople: count,
  activeFirms: count,
  totalFirms: count,
  changes: count,
  previousChanges: count,
  /** One point a day (a week when 90 days), oldest first. */
  trend: z.array(z.object({ from: z.string(), people: count, changes: count })),
  /** Every part of the app, most people first; the ones nobody opened are at the end with zeros. */
  areas: z.array(
    z.object({
      area: z.enum(USAGE_AREAS),
      people: count,
      previousPeople: count,
      firms: count,
      changes: count,
      corrections: count,
      planBlocks: count,
      failures: count,
      slow: count,
    }),
  ),
  /** What to look at first, most serious first. */
  hints: z.array(z.object({ kind: adminUsageHintKind, area: z.enum(USAGE_AREAS), value: count })),
  /** The first day with any numbers; null = nothing recorded yet. */
  since: z.string().nullable(),
});
export type AdminUsageView = z.infer<typeof adminUsageView>;
