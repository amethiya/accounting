import { useMemo } from 'react';

import type { FeatureAccessContext } from '../../features/feature-search/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/** The admin portal's access context for search and guides (T-4107 D2): fail closed on any unknown key. */
export function useFeatureAccessContext(): FeatureAccessContext {
  const authenticated = useSessionStore((state) => state.status === 'authenticated');
  const permissions = useSessionStore((state) => state.permissions);
  return useMemo(
    () => ({ authenticated, has: (key: string) => authenticated && permissions.includes(key) }),
    [authenticated, permissions],
  );
}
