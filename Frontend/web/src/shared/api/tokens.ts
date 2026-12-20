import { z } from 'zod';

/**
 * The only module in this app that touches `localStorage` (T-0208, decision
 * #1). Holds a single namespaced JSON blob: the refresh token plus an
 * *advisory* snapshot of the session (`user`, `defaultScope`, `permissions`,
 * `activeCompanyId`). The snapshot exists because `POST /auth/refresh`
 * returns tokens only and `GET /auth/me` returns no scope/permissions — so a
 * reloaded page has no other way to know the caller's effective permissions
 * without also holding `roles.view`, which most roles don't (T-0208, decision
 * #2). It is advisory only: the server remains the authority (HANDOFF §4.4).
 * A stale snapshot can make the UI offer an action the API then refuses —
 * that is the correct failure, not a bug in this file.
 *
 * The access token is deliberately NOT stored here — it lives in memory only
 * (shared/model/session.store.ts) and is re-derived via `/auth/refresh`.
 *
 * Migration note (T-0208, decision #1, open question #3): a refresh token in
 * `localStorage` is readable by any successful XSS. The accepted mitigation
 * today is the backend's single-active-session registry (revoke-on-relogin
 * + push logout on `SESSION_REVOKED`). The clean fix is an httpOnly,
 * `SameSite=Strict` refresh cookie — a backend ticket adding
 * `@fastify/cookie` and changing the `/auth/refresh` contract. When that
 * lands, this file is the only one that should need to change.
 */

/** Exported only so the cross-tab `storage` listener can match the event's key (T-0605 D9). */
export const SESSION_STORAGE_KEY = 'booksERP.web.session';
const STORAGE_KEY = SESSION_STORAGE_KEY;

const scopeTypeSchema = z.enum(['platform', 'partner', 'ca_firm', 'company']);

const storedSessionSchema = z.object({
  refreshToken: z.string().min(1),
  user: z.object({
    id: z.string(),
    email: z.string(),
    fullName: z.string(),
    mfaEnabled: z.boolean(),
  }),
  defaultScope: z.object({ scopeType: scopeTypeSchema, scopeId: z.string().nullable() }).nullable(),
  permissions: z.array(z.string()),
  /** Legacy (pre-T-0603) field: still written for a downgrade, and read when `actingContext` is absent. */
  activeCompanyId: z.string().nullable(),
  /** T-0603 D1: the one acting context. Absent in a snapshot written by an older build. */
  actingContext: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('company'), companyId: z.string() }),
      z.object({
        kind: z.literal('scope'),
        scopeType: z.enum(['ca_firm', 'partner', 'platform']),
        scopeId: z.string().nullable(),
      }),
    ])
    .nullable()
    .optional(),
});

export type StoredSession = z.infer<typeof storedSessionSchema>;

export type StoredActingContext = NonNullable<StoredSession['actingContext']>;

/** The acting context of a stored snapshot, migrating an old snapshot that only had `activeCompanyId`. */
export function storedActingContext(stored: StoredSession): StoredActingContext | null {
  if (stored.actingContext !== undefined) return stored.actingContext;
  return stored.activeCompanyId ? { kind: 'company', companyId: stored.activeCompanyId } : null;
}

/**
 * Read the persisted session. Returns `null` for "no session" — absent,
 * corrupt, or hand-edited storage all collapse to the same clean signed-out
 * result rather than throwing (T-0208 AC #3).
 */
export function readStoredSession(): StoredSession | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) {
    return null;
  }
  try {
    const parsed = storedSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Overwrite the persisted session blob. Never throws — a storage failure (private mode, quota) just means the session won't survive a reload. */
export function writeStoredSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Intentionally swallowed — see doc comment above.
  }
}

/** Remove the persisted session entirely (sign-out, failed refresh). */
export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Intentionally swallowed — see doc comment above.
  }
}
