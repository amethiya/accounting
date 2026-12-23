import { create } from 'zustand';

import { sessionStorage } from './storage';
import type { SessionUser, SignOutReason, StoredSession, Workspace } from './types';

/** `offline`: a saved session exists but the server could not be reached to resume it. */
export type SessionStatus = 'starting' | 'offline' | 'signedIn' | 'signedOut';

interface SessionState {
  status: SessionStatus;
  /** In memory only. */
  accessToken: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  workspace: Workspace | null;
  signOutReason: SignOutReason | null;
  /** Goes up on every sign-in and sign-out, so a slow reply from an older session is never applied to a newer one. */
  epoch: number;
  /** Holds the new session. The caller moves `status` on once there is a screen to show. */
  begin: (session: StoredSession, accessToken: string) => Promise<void>;
  rotate: (accessToken: string, refreshToken: string, epoch: number) => Promise<void>;
  setWorkspace: (workspace: Workspace) => Promise<void>;
  end: (reason: SignOutReason | null) => Promise<void>;
}

/** Writes run one after another, so an older write can never finish after a newer one. */
let writes: Promise<unknown> = Promise.resolve();
function queue(task: () => Promise<void>): Promise<void> {
  const next = writes.then(task, task);
  writes = next.catch(() => undefined);
  return next;
}

function save(state: SessionState): Promise<void> {
  if (!state.user || !state.refreshToken) return Promise.resolve();
  const stored: StoredSession = { refreshToken: state.refreshToken, user: state.user, workspace: state.workspace };
  return queue(() => sessionStorage.write(JSON.stringify(stored)));
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'starting',
  accessToken: null,
  refreshToken: null,
  user: null,
  workspace: null,
  signOutReason: null,
  epoch: 0,

  begin: (session, accessToken) => {
    set((s) => ({ ...session, accessToken, status: 'starting', signOutReason: null, epoch: s.epoch + 1 }));
    return save(get());
  },
  rotate: async (accessToken, refreshToken, epoch) => {
    if (get().epoch !== epoch || !get().user) return;
    set({ accessToken, refreshToken });
    await save(get());
  },
  setWorkspace: (workspace) => {
    set({ workspace });
    return save(get());
  },
  end: (reason) => {
    set((s) => ({
      status: 'signedOut',
      accessToken: null,
      refreshToken: null,
      user: null,
      workspace: null,
      signOutReason: reason,
      epoch: s.epoch + 1,
    }));
    return queue(() => sessionStorage.clear());
  },
}));
