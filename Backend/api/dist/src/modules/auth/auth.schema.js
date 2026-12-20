import { localeCode, passwordPolicy } from '@books/shared';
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
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(1),
    /** Present only when the account has MFA enabled; otherwise omitted. */
    mfaCode: z.string().trim().min(1).optional(),
});
export const scopeTypeSchema = z.enum(['platform', 'partner', 'ca_firm', 'company']);
export const loginResponse = z.object({
    accessToken: z.string(),
    accessTokenExpiresInSeconds: z.number().int(),
    refreshToken: z.string(),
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
/** MFA was required and the caller must resubmit with `mfaCode` — no tokens are issued yet. */
export const mfaRequiredResponse = z.object({
    mfaRequired: z.literal(true),
});
export const refreshBody = z.object({
    refreshToken: z.string().min(1),
});
export const refreshResponse = z.object({
    accessToken: z.string(),
    accessTokenExpiresInSeconds: z.number().int(),
    refreshToken: z.string(),
    refreshTokenExpiresInSeconds: z.number().int(),
});
export const changePasswordBody = z.object({
    currentPassword: z.string().min(1),
    newPassword: passwordSchema,
});
export const mfaEnrollResponse = z.object({
    /** otpauth:// URI — the frontend renders this as a QR code. Never logged (HANDOFF security bar). */
    otpauthUrl: z.string(),
    /** Shown once, alongside the QR code, for manual entry. */
    secret: z.string(),
});
export const mfaVerifyBody = z.object({
    code: z.string().trim().min(6).max(10),
});
export const mfaVerifyResponse = z.object({
    /** Shown exactly once — store them safely, they cannot be retrieved again. */
    recoveryCodes: z.array(z.string()),
});
export const mfaDisableBody = z.object({
    password: z.string().min(1),
});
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
export const sessionIdParams = z.object({ userId: z.string().uuid(), sid: z.string().uuid() });
//# sourceMappingURL=auth.schema.js.map