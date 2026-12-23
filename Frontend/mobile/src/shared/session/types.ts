/** Who the user is acting as: one company's books, or their accounting firm across all its clients. */
export type Workspace = { kind: 'company'; id: string; name: string } | { kind: 'firm'; id: string; name: string };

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
    const workspace = w && (w.kind === 'company' || w.kind === 'firm') && typeof w.id === 'string' ? w : null;
    return { refreshToken: value.refreshToken, user: value.user, workspace };
  } catch {
    return null;
  }
}
