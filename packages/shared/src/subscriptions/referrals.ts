import { z } from 'zod';

import { listQuery, paginated } from '../pagination.js';

/**
 * Refer and earn (M26): a customer of the platform shares its code. The new customer gets money off its bills from the
 * start, and the one who shared gets money off once the new customer has paid a bill. Never cash, and never a partner's
 * own clients, whose bills the partner sends. Money is a decimal string.
 */
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Up to 1,00,000. */
const reward = z.string().regex(/^(\d{1,5}(\.\d{1,2})?|100000(\.0{1,2})?)$/);

/** Eight letters and digits, without the ones that look alike (0 and O, 1, I and L). */
export const REFERRAL_CODE_PATTERN = /^[A-HJKMNP-Z2-9]{8}$/;
/** People type codes in small letters and with gaps. */
export const normalizeReferralCode = (value: string): string => value.replace(/[\s-]/g, '').toUpperCase();
export const referralCode = z.string().max(40).transform(normalizeReferralCode).pipe(z.string().regex(REFERRAL_CODE_PATTERN));

/** `joined` waits for the new customer's first payment; `declined` was refused by the platform's staff. */
export const referralStatus = z.enum(['joined', 'earned', 'declined']);
export type ReferralStatus = z.infer<typeof referralStatus>;

// ------------------------------------------------------------- the customer's page

export const referralOverview = z.object({
  /** The programme is on and this customer buys its plan from the platform. */
  available: z.boolean(),
  code: z.string().nullable(),
  /** Opens the website's "ask for a demo" form with the code filled in. Null until the website's address is set. */
  link: z.string().nullable(),
  /** What the one who shares gets, and what the new customer gets. */
  referrerReward: z.string(),
  friendReward: z.string(),
  /** Money off that is left for the next bills. */
  balance: z.string(),
  earnedTotal: z.string(),
  usedTotal: z.string(),
  /** Newest first, at most 100. `name` is shortened: another business's full name is not ours to show. */
  friends: z.array(z.object({ id: uuid, name: z.string(), status: referralStatus, reward: z.string(), joinedOn: day })),
  /** This customer is new enough to enter somebody else's code. */
  canUseCode: z.boolean(),
});
export type ReferralOverview = z.infer<typeof referralOverview>;

export const referralUseCodeRequest = z.object({ code: referralCode }).strict();
export type ReferralUseCodeRequest = z.infer<typeof referralUseCodeRequest>;

// ------------------------------------------------------------------ platform staff

export const referralSettingsView = z.object({ enabled: z.boolean(), referrerReward: z.string(), friendReward: z.string(), version: z.number().int() });
export type ReferralSettingsView = z.infer<typeof referralSettingsView>;

export const referralSettingsRequest = z
  .object({ enabled: z.boolean(), referrerReward: reward, friendReward: reward, version: z.number().int().min(1) })
  .strict()
  .refine((v) => !v.enabled || Number(v.referrerReward) > 0, { path: ['referrerReward'], message: 'Enter a reward greater than zero.' });
export type ReferralSettingsRequest = z.infer<typeof referralSettingsRequest>;

const party = z.object({ type: z.enum(['partner', 'company']), id: uuid, name: z.string() });

export const referralView = z.object({
  id: uuid,
  code: z.string(),
  referrer: party,
  friend: party,
  status: referralStatus,
  referrerReward: z.string(),
  friendReward: z.string(),
  joinedOn: day,
  earnedOn: day.nullable(),
  declineReason: z.string().nullable(),
});
export type ReferralView = z.infer<typeof referralView>;

export const referralListQuery = listQuery.omit({ sort: true }).extend({ status: referralStatus.optional() });
export type ReferralListQuery = z.infer<typeof referralListQuery>;
export const referralListResponse = paginated(referralView).extend({
  /** Over all referrals, whatever the filter. */
  totals: z.object({ joined: z.number().int(), earned: z.number().int(), given: z.string(), used: z.string() }),
});
export type ReferralListResponse = z.infer<typeof referralListResponse>;

export const referralDeclineRequest = z.object({ reason: z.string().trim().min(3).max(500) }).strict();
export type ReferralDeclineRequest = z.infer<typeof referralDeclineRequest>;
