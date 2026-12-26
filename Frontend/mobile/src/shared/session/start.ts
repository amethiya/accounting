import { sessionStorage } from './storage';
import { useSession } from './store';
import { parseStoredSession, PLATFORM } from './types';
import type { Workspace } from './types';
import { refreshTokens } from '../api/client';
import { listCompanies, listScopes, logout, openCompany } from '../api/endpoints';
import type { LoginResult } from '../api/endpoints';
import { useLock } from '../phone/lock';

/** Resumes the saved session when the app opens, or after "Try again" on the offline screen. */
export async function resumeSession(): Promise<void> {
  const state = useSession.getState();
  if (!state.user) {
    const stored = parseStoredSession(await sessionStorage.read().catch(() => null));
    if (!stored) {
      useSession.setState({ status: 'signedOut' });
      return;
    }
    useSession.setState({ ...stored, status: 'starting' });
  } else {
    useSession.setState({ status: 'starting' });
  }
  const outcome = await refreshTokens();
  if (outcome === 'ok') useSession.setState({ status: 'signedIn' });
  else if (outcome === 'unreachable') useSession.setState({ status: 'offline' });
}

/** Where to land after signing in: the person's own firm or company. Null when they must choose. */
async function firstWorkspace(scope: LoginResult['defaultScope']): Promise<Workspace | null> {
  if (scope?.scopeType === 'platform') return PLATFORM;
  if (scope?.scopeType === 'company' && scope.scopeId) {
    const company = await openCompany(scope.scopeId);
    return { kind: 'company', id: company.id, name: company.name };
  }
  const firms = (await listScopes()).data.filter((s) => s.scopeType === 'ca_firm' && s.scopeId !== null);
  const firm = firms.find((f) => f.scopeId === scope?.scopeId) ?? (firms.length === 1 ? firms[0] : undefined);
  if (firm?.scopeId) return { kind: 'firm', id: firm.scopeId, name: firm.name };
  const companies = await listCompanies('', 1);
  const only = companies.total === 1 ? companies.data[0] : undefined;
  if (!only) return null;
  const company = await openCompany(only.id);
  return { kind: 'company', id: company.id, name: company.name };
}

/** Finishes a sign-in: keeps the session, then opens the first workspace. If that fails the person chooses one by hand. */
export async function enter(result: LoginResult): Promise<void> {
  const { id, email, fullName } = result.user;
  // The password was just typed, so the finger is not asked for as well.
  useLock.setState({ locked: false });
  await useSession.getState().begin({ refreshToken: result.refreshToken, user: { id, email, fullName }, workspace: null }, result.accessToken);
  const { epoch } = useSession.getState();
  const workspace = await firstWorkspace(result.defaultScope).catch(() => null);
  if (useSession.getState().epoch !== epoch) return;
  if (workspace) await useSession.getState().setWorkspace(workspace);
  useSession.setState({ status: 'signedIn' });
}

/** Signs out here even when the server can't be reached: the saved session is wiped from the phone either way. */
export async function signOut(): Promise<void> {
  await logout().catch(() => undefined);
  await useSession.getState().end(null);
}
