import { localeCode, loginIdToEmail, passwordPolicy } from '@books/shared';
import { z } from 'zod';

/**
 * Request/response shapes for the auth module (T-0204, T-0201). HANDOFF §6.5:
 * Zod is the single source for validation + types.
 *
 * Registration is invite-only (open question #11, closed by T-0703): the
 * accept-invitation schemas live in @books/shared/users with the invitation
 * contract; its response is `loginResponse` below.
 */

/** One password policy for change-password and invitation acceptance (T-0703): defined in @books/shared. */
const passwordSchema = passwordPolicy;

export const loginBody = z.object({
  /** An email, or a mobile number for a customer who signs in with one. */
  email: z.string().trim().min(1).max(254).transform(loginIdToEmail).pipe(z.string().email()),
  password: z.string().min(1),
  /** The person's own password, sent with a starting password someone else made (`AUTH_PASSWORD_CHANGE_REQUIRED`). */
  newPassword: passwordSchema.optional(),
  /** Present only when the account has MFA enabled; otherwise omitted. */
  mfaCode: z.string().trim().min(1).optional(),
});
export type LoginBody = z.infer<typeof loginBody>;

export const scopeTypeSchema = z.enum(['platform', 'partner', 'ca_firm', 'company']);

export const loginResponse = z.object({
  accessToken: z.string(),
  accessTokenExpiresInSeconds: z.number().int(),
  /** Not sent to a browser portal, which holds it in an httpOnly cookie (common/session-tokens.ts). */
  refreshToken: z.string().optional(),
  refreshTokenExpiresInSeconds: z.number().int(),
  user: z.object({
    id: z.string().uuid(),
    email: z.string(),
    fullName: z.string(),
    mfaEnabled: z.boolean(),
  }),
  /**
   * Set only when the user holds exactly one role assignment (the common
   * case for a fresh demo/company user) — see auth.service.ts's
   * `resolveDefaultScope` for why a multi-scope user gets `null` here and
   * must pick a scope explicitly (via `X-Company-Id` or the equivalent for
   * a non-company scope) before permissions can be resolved.
   */
  defaultScope: z.object({ scopeType: scopeTypeSchema, scopeId: z.string().uuid().nullable() }).nullable(),
  /** Effective permission keys for `defaultScope`; empty when it is null. */
  permissions: z.array(z.string()),
});
export type LoginResponse = z.infer<typeof loginResponse>;

/** The password was right and the caller must resubmit with `mfaCode` — no tokens are issued yet. */
export const mfaRequiredResponse = z.object({
  mfaRequired: z.literal(true),
});

export const refreshBody = z.object({
  /** Sent by a client that keeps the token itself (the phone app). A browser portal's token comes in its cookie. */
  refreshToken: z.string().min(1).optional(),
  /** Whose session the caller expects: the cookie may meanwhile belong to someone who signed in from another tab. */
  userId: z.string().uuid().optional(),
});
export type RefreshBody = z.infer<typeof refreshBody>;

export const refreshResponse = z.object({
  accessToken: z.string(),
  accessTokenExpiresInSeconds: z.number().int(),
  refreshToken: z.string().optional(),
  refreshTokenExpiresInSeconds: z.number().int(),
});
export type RefreshResponse = z.infer<typeof refreshResponse>;

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordBody = z.infer<typeof changePasswordBody>;

export const forgotPasswordBody = z.object({ email: z.string().trim().max(254).email() });
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBody>;

export const resetPasswordBody = z.object({ token: z.string().min(1).max(200), newPassword: passwordSchema });
export type ResetPasswordBody = z.infer<typeof resetPasswordBody>;

export const mfaEnrollBody = z.object({ password: z.string().min(1) });
export type MfaEnrollBody = z.infer<typeof mfaEnrollBody>;

export const mfaEnrollResponse = z.object({
  /** otpauth:// URI, for an authenticator app on the same device. Never logged (HANDOFF security bar). */
  otpauthUrl: z.string(),
  /** The same as a QR image (`data:` URI). */
  qr: z.string(),
  /** Shown once, alongside the QR code, for manual entry. */
  secret: z.string(),
});

export const mfaVerifyBody = z.object({
  code: z.string().trim().min(6).max(10),
});
export type MfaVerifyBody = z.infer<typeof mfaVerifyBody>;

export const mfaVerifyResponse = z.object({
  /** Shown exactly once — store them safely, they cannot be retrieved again. */
  recoveryCodes: z.array(z.string()),
});

export const mfaDisableBody = z.object({
  password: z.string().min(1),
});
export type MfaDisableBody = z.infer<typeof mfaDisableBody>;

export const meResponse = z.object({
  id: z.string().uuid(),
  email: z.string(),
  fullName: z.string(),
  mfaEnabled: z.boolean(),
  /** T-0702: null = follow the company or brand default. */
  locale: localeCode.nullable(),
});

export const sessionResponse = z.object({
  id: z.string().uuid(),
  deviceLabel: z.string().nullable(),
  userAgent: z.string().nullable(),
  ipAddress: z.string().nullable(),
  createdAt: z.date(),
  lastSeenAt: z.date(),
});
export const sessionListResponse = z.array(sessionResponse);

export const userIdParams = z.object({ userId: z.string().uuid() });
export type UserIdParams = z.infer<typeof userIdParams>;

export const sessionIdParams = z.object({ userId: z.string().uuid(), sid: z.string().uuid() });
export type SessionIdParams = z.infer<typeof sessionIdParams>;
