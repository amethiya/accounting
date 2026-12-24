import { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * Typed calls against the `auth` module, matching the real contract now that
 * T-0204 has shipped and passed review: `Backend/api/src/modules/auth/auth.schema.ts`
 * is the source of truth.
 *
 * Login is a **single call**, not a two-step challenge/token flow: `mfaCode`
 * is submitted (or omitted) on the same request as the credentials. When the
 * account has MFA enabled and `mfaCode` is omitted, the server responds
 * `{ mfaRequired: true }` with no tokens — the UI resubmits the *same*
 * email/password plus the code the user enters next.
 */

export const loginRequest = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  /** Only sent once the user has entered it, after a first attempt came back `mfaRequired`. */
  mfaCode: z.string().min(1).optional(),
});
export type LoginRequest = z.infer<typeof loginRequest>;

const scopeTypeSchema = z.enum(['platform', 'partner', 'ca_firm', 'company']);

const authenticatedSession = z.object({
  accessToken: z.string(),
  accessTokenExpiresInSeconds: z.number().int(),
  user: z.object({
    id: z.string(),
    email: z.string(),
    fullName: z.string(),
    mfaEnabled: z.boolean(),
  }),
  defaultScope: z.object({ scopeType: scopeTypeSchema, scopeId: z.string().uuid().nullable() }).nullable(),
  permissions: z.array(z.string()),
});
/** Tokens + user + resolved scope, returned once MFA (if enabled) has passed. */
export type AuthSuccess = z.infer<typeof authenticatedSession>;

const mfaChallenge = z.object({
  mfaRequired: z.literal(true),
});

/** `POST /api/v1/auth/login` response — either tokens, or `{ mfaRequired: true }` when a code is still needed. */
export const loginResponse = z.union([authenticatedSession, mfaChallenge]);
export type LoginResponse = z.infer<typeof loginResponse>;

/**
 * `POST /api/v1/auth/login`. Fails as `ApiError` (see shared/api/client.ts) if
 * the backend rejects the credentials or the account is locked.
 */
export async function login(body: LoginRequest, signal?: AbortSignal): Promise<LoginResponse> {
  const raw = await apiFetch<unknown>('/auth/login', { method: 'POST', body, ...(signal ? { signal } : {}) });
  return loginResponse.parse(raw);
}

export const refreshResult = z.object({
  accessToken: z.string(),
  accessTokenExpiresInSeconds: z.number().int(),
});
export type RefreshResult = z.infer<typeof refreshResult>;

export interface RefreshRequest {
  /** Whose session this tab holds. The cookie may meanwhile belong to someone who signed in from another tab. */
  userId: string;
}

/**
 * `POST /api/v1/auth/refresh` — public, excluded from `client.ts`'s own
 * retry interceptor (intercepting the endpoint the interceptor itself calls
 * would recurse). No user, scope or permissions come back — tokens only
 * (T-0208 decision #2). The refresh token travels in the httpOnly cookie and rotates on every call.
 */
export async function refresh(body: RefreshRequest, signal?: AbortSignal): Promise<RefreshResult> {
  const raw = await apiFetch<unknown>('/auth/refresh', { method: 'POST', body, ...(signal ? { signal } : {}) });
  return refreshResult.parse(raw);
}

/**
 * `POST /api/v1/auth/logout` — selfService; `204`. Ends the server-side
 * session (single-active-session registry). Callers must clear local state
 * even when this rejects (T-0208 AC #8) — that clearing happens at the call
 * site (widgets/app-shell/UserMenu.tsx), not here.
 */
export async function logout(signal?: AbortSignal): Promise<void> {
  await apiFetch<void>('/auth/logout', { method: 'POST', ...(signal ? { signal } : {}) });
}

export const meResult = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  mfaEnabled: z.boolean(),
});
export type MeResult = z.infer<typeof meResult>;

/**
 * `GET /api/v1/auth/me` — selfService. Returns identity only, no scope or
 * permissions (T-0208 decision #2, open question #1) — typed here for
 * completeness; nothing in this ticket calls it yet.
 */
export async function me(signal?: AbortSignal): Promise<MeResult> {
  const raw = await apiFetch<unknown>('/auth/me', signal ? { signal } : {});
  return meResult.parse(raw);
}

/** `POST /api/v1/auth/change-password`: `204`, and every session of this person ends, this one too. */
export async function changePassword(body: { currentPassword: string; newPassword: string }): Promise<void> {
  await apiFetch<void>('/auth/change-password', { method: 'POST', body });
}

/** What an authenticator app needs: the QR image (`data:` URI), and the same key to type in by hand. */
export const mfaSetup = z.object({ otpauthUrl: z.string(), qr: z.string(), secret: z.string() });
export type MfaSetup = z.infer<typeof mfaSetup>;

/** `POST /api/v1/auth/mfa/enroll`: starts two-step sign-in. It is not on until `verifyMfa` proves that the app works. */
export async function enrollMfa(password: string): Promise<MfaSetup> {
  return mfaSetup.parse(await apiFetch<unknown>('/auth/mfa/enroll', { method: 'POST', body: { password } }));
}

/** `POST /api/v1/auth/mfa/verify`: turns it on and answers the recovery codes, which are shown this once. */
export async function verifyMfa(code: string): Promise<string[]> {
  const raw = await apiFetch<unknown>('/auth/mfa/verify', { method: 'POST', body: { code } });
  return z.object({ recoveryCodes: z.array(z.string()) }).parse(raw).recoveryCodes;
}

/** `POST /api/v1/auth/mfa/disable`: `204`, and every session of this person ends, this one too. */
export async function disableMfa(password: string): Promise<void> {
  await apiFetch<void>('/auth/mfa/disable', { method: 'POST', body: { password } });
}
