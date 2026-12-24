import { useMemo } from 'react';

import { NAV_TREE } from './navTree.js';
import type { NavSection } from './navTree.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/**
 * The nav tree filtered by the session's permissions (T-4221 D3). A leaf with a `permission` shows
 * only when the session holds it, and a section with no visible leaf disappears. Fail closed.
 */
export function useVisibleNavSections(): NavSection[] {
  const permissions = useSessionStore((state) => state.permissions);
  const authenticated = useSessionStore((state) => state.status === 'authenticated');
  // A partner's people share this portal; everyone else in it is the platform's own staff.
  const isPartner = useSessionStore((state) => state.defaultScope?.scopeType === 'partner');
  return useMemo(
    () =>
      NAV_TREE.map((section) => ({
        ...section,
        items: section.items.filter(
          (leaf) => !(leaf.platformOnly && isPartner) && (leaf.permission === undefined || (authenticated && permissions.includes(leaf.permission))),
        ),
      })).filter((section) => section.items.length > 0),
    [permissions, authenticated, isPartner],
  );
}
