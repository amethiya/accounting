import { z } from 'zod';

/**
 * The only module in this app that touches `localStorage` for the session (T-0208). It holds an *advisory* snapshot
 * (`user`, `defaultScope`, `permissions`, the acting context) and no token: the refresh token is in an httpOnly cookie
 * that page scripts cannot read (the API's `common/session-tokens.ts`), and the access token is in memory only
 * (shared/model/session.store.ts).
 *
 * The snapshot exists because `POST /auth/refresh` returns tokens only and `GET /auth/me` returns no scope or
 * permissions, so a reloaded page has no other way to know who is signed in. The server remains the authority
 * (HANDOFF §4.4): a stale snapshot can make the UI offer an action the API then refuses, which is the correct failure.
 */

/** Exported only so the cross-tab `storage` listener can match the event's key (T-0605 D9). */
export const SESSION_STORAGE_KEY = 'booksERP.web.session';
const STORAGE_KEY = SESSION_STORAGE_KEY;

const scopeTypeSchema = z.enum(['platform', 'partner', 'ca_firm', 'company']);

const storedSessionSchema = z.object({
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

/** What this tab had open before a reload; in a new tab, what was used last. Migrates an old snapshot that only had `activeCompanyId`. */
export function storedActingContext(stored: StoredSession): StoredActingContext | null {
  const ownTab = readTabContext(stored.user.id);
  if (ownTab) return ownTab;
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
    window.sessionStorage.removeItem(TAB_CONTEXT_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Intentionally swallowed — see doc comment above.
  }
}

/**
 * The company or firm open in THIS tab. An accountant keeps two clients open side by side, and `localStorage` is shared
 * by every tab: without this, reloading the first tab would open the second tab's client.
 */
const TAB_CONTEXT_KEY = 'booksERP.web.tab-context';
const tabContextSchema = z.object({ userId: z.string(), actingContext: storedSessionSchema.shape.actingContext });

export function readTabContext(userId: string): StoredActingContext | null {
  try {
    const parsed = tabContextSchema.safeParse(JSON.parse(window.sessionStorage.getItem(TAB_CONTEXT_KEY) ?? 'null'));
    return parsed.success && parsed.data.userId === userId ? (parsed.data.actingContext ?? null) : null;
  } catch {
    return null;
  }
}

export function writeTabContext(userId: string, actingContext: StoredActingContext | null): void {
  try {
    window.sessionStorage.setItem(TAB_CONTEXT_KEY, JSON.stringify({ userId, actingContext }));
  } catch {
    // The tab only forgets its company on a reload.
  }
}
