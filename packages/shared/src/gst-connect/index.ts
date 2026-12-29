import { z } from 'zod';

import { recordVersion } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-7101 - the approved GST company that passes e-invoices and e-way bills to the government. The platform has one
 * account with it, entered in the admin portal; each company then chooses to use it. `sample` sends nothing anywhere.
 */
export const GST_CONNECT_PROVIDERS = ['sample', 'cleartax'] as const;
export const gstConnectProvider = z.enum(GST_CONNECT_PROVIDERS);
export type GstConnectProvider = z.infer<typeof gstConnectProvider>;

export const GST_CONNECT_KEY_MAX = 4000;
export const gstConnectSettingsBody = z
  .object({
    version: recordVersion,
    provider: gstConnectProvider,
    /** The address the provider gave with the account. Null for `sample`. */
    baseUrl: z.string().trim().max(300, VALIDATION_CODES.TOO_LONG).regex(/^https:\/\/[^\s/?#]+$/, VALIDATION_CODES.FORMAT_INVALID).nullable(),
    /** False for the provider's practice account: its numbers look real and are not. */
    isLive: z.boolean(),
  })
  .strict()
  .refine((b) => b.provider === 'sample' || b.baseUrl !== null, { path: ['baseUrl'], message: VALIDATION_CODES.REQUIRED });
export type GstConnectSettingsBody = z.infer<typeof gstConnectSettingsBody>;
export const gstConnectKeyBody = z.object({ key: z.string().trim().min(8).max(GST_CONNECT_KEY_MAX).regex(/^[\x21-\x7e]+$/, VALIDATION_CODES.FORMAT_INVALID) }).strict();
export const gstConnectSwitchBody = z.object({ on: z.boolean() }).strict();
export type GstConnectSwitchBody = z.infer<typeof gstConnectSwitchBody>;

/** Why a call to the provider failed. `refused` carries the government's own words. */
export const GST_CONNECT_PROBLEMS = ['key', 'busy', 'unreachable', 'unexpected', 'refused'] as const;
export type GstConnectProblem = (typeof GST_CONNECT_PROBLEMS)[number];

export const gstConnectView = z.object({
  version: z.number().int(),
  on: z.boolean(),
  provider: gstConnectProvider,
  baseUrl: z.string().nullable(),
  isLive: z.boolean(),
  /** The key's last four characters; the key itself never leaves the server. */
  keyEnding: z.string().nullable(),
  tested: z.object({ at: z.string(), ok: z.boolean() }).nullable(),
  companies: z.number().int(),
});
export type GstConnectView = z.infer<typeof gstConnectView>;
export const gstConnectTestResult = z.object({ ok: z.boolean(), problem: z.enum(GST_CONNECT_PROBLEMS).nullable(), settings: gstConnectView });
export type GstConnectTestResult = z.infer<typeof gstConnectTestResult>;

/** What a company sees of it. */
export const gstConnectStatus = z.object({
  /** The platform has switched it on. */
  available: z.boolean(),
  /** This company uses it. */
  on: z.boolean(),
  provider: gstConnectProvider,
  /** Every number it gives now is for practice only. */
  practice: z.boolean(),
});
export type GstConnectStatus = z.infer<typeof gstConnectStatus>;

/** How a number came into the app: typed or read from the portal's file by a person, or straight from the provider. */
export const governmentNumberSource = z.enum(['typed', 'direct']);
export type GovernmentNumberSource = z.infer<typeof governmentNumberSource>;
/** The government's four reasons for a cancellation. */
export const GOVERNMENT_CANCEL_REASONS = ['duplicate', 'mistake', 'order_cancelled', 'other'] as const;
export const governmentCancelReason = z.enum(GOVERNMENT_CANCEL_REASONS);
export type GovernmentCancelReason = z.infer<typeof governmentCancelReason>;
