import { useQuery } from '@tanstack/react-query';

import { useSession } from './store';
import { myPermissions } from '../api/endpoints';

/** The start of every query key, so one workspace's data is never shown in another. */
export function useWorkspaceKey(): readonly [string, string] {
  const workspace = useSession((s) => s.workspace);
  const userId = useSession((s) => s.user?.id);
  return [userId ?? '-', workspace ? `${workspace.kind}:${workspace.id}` : '-'];
}

/** Alerts belong to the person, whichever books are open. */
export function useAlertsKey(): readonly [string, 'myAlerts'] {
  return [useSession((s) => s.user?.id) ?? '-', 'myAlerts'];
}

/** What this person may do in the open workspace. It only hides buttons: the server checks every request itself. */
export function useAccess() {
  const key = useWorkspaceKey();
  const ready = useSession((s) => s.status === 'signedIn' && s.workspace !== null);
  const result = useQuery({ queryKey: [...key, 'permissions'], queryFn: ({ signal }) => myPermissions(signal), enabled: ready });
  const granted = result.data?.permissions ?? [];
  return { ...result, can: (permission: string) => granted.includes(permission), canApprove: granted.some((p) => p.endsWith('.approve')) };
}
