/** Who the user is acting as: one company's books, their accounting firm across all its clients, or the platform's own team. */
export interface Workspace {
  kind: 'company' | 'firm' | 'platform';
  id: string;
  name: string;
}
/** There is one platform, so it needs no id or name from the server. */
export const PLATFORM: Workspace = { kind: 'platform', id: 'platform', name: '' };

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
}

/** What is kept in the phone's secure storage. Permissions are never stored: they are asked for again each time. */
export interface StoredSession {
  refreshToken: string;
  user: SessionUser;
  workspace: Workspace | null;
}

export type SignOutReason = 'signedOutElsewhere' | 'sessionExpired' | 'sessionEnded';

export function parseStoredSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredSession> | null;
    if (!value || typeof value.refreshToken !== 'string' || value.refreshToken === '') return null;
    if (!value.user || typeof value.user.id !== 'string') return null;
    const w = value.workspace;
    const workspace = w && (w.kind === 'company' || w.kind === 'firm' || w.kind === 'platform') && typeof w.id === 'string' ? w : null;
    return { refreshToken: value.refreshToken, user: value.user, workspace };
  } catch {
    return null;
  }
}
