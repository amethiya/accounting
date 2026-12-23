import { hasPortalLook } from '@books/shared';

import { useNavFeatureGates } from './navGates.js';
import { NAV_SECTIONS, PORTAL_LEAVES } from './navTree.js';
import type { NavLeaf, NavSection } from './navTree.js';
import { modeOf } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';

export interface VisibleNavSection extends Omit<NavSection, 'items'> {
  items: NavLeaf[];
}

/**
 * Filters the nav tree down to what this session may see (T-0311 D8, T-0603 D4, T-4004 D1/D3).
 * A leaf shows when its mode matches, its permission is held (`null` always shows; `anyOf` needs one),
 * a client-side-only leaf has been admitted as the client itself, and its feature gate is on.
 * A section shows when at least one leaf does. An unauthenticated session, an unknown key, a feature
 * that has not answered, or a context still syncing all resolve to hidden: fail closed (HANDOFF §4.4).
 * The UI only hides; the server enforces.
 */
export function useVisibleNav(): VisibleNavSection[] {
  const status = useSessionStore((state) => state.status);
  const permissions = useSessionStore((state) => state.permissions);
  const contextStatus = useSessionStore((state) => state.contextStatus);
  const context = useSessionStore((state) => state.actingContext ?? state.resolvedContext);
  const via = useSessionStore((state) => state.via);
  const gates = useNavFeatureGates();

  if (status !== 'authenticated' || contextStatus !== 'ready') return [];
  const mode = modeOf(context);
  const portal = mode === 'company' && hasPortalLook((key) => permissions.includes(key));

  const leafVisible = (section: NavSection, leaf: NavLeaf): boolean => {
    if (portal && !PORTAL_LEAVES.has(leaf.id)) return false;
    const leafMode = leaf.mode ?? section.mode;
    if (leafMode !== 'any' && leafMode !== mode) return false;
    if (leaf.clientSideOnly && via?.scopeType !== 'company' && via?.scopeType !== 'platform') return false;
    if (leaf.feature && !gates[leaf.feature]) return false;
    if (leaf.anyOf) return leaf.anyOf.some((key) => permissions.includes(key));
    if (leaf.alsoAnyOf && !leaf.alsoAnyOf.some((key) => permissions.includes(key))) return false;
    if (leaf.allOf && !leaf.allOf.every((key) => permissions.includes(key))) return false;
    return leaf.permission === null || permissions.includes(leaf.permission);
  };

  return NAV_SECTIONS.flatMap((section) => {
    if (section.mode !== 'any' && section.mode !== mode) return [];
    const items = section.items.filter((leaf) => leafVisible(section, leaf));
    return items.length > 0 ? [{ ...section, items }] : [];
  });
}

/** True while the shell should show its nav skeleton instead of links. */
export function useNavSyncing(): boolean {
  return useSessionStore((state) => state.contextStatus !== 'ready');
}
