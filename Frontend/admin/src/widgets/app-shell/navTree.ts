import { Handshake, HardDrive, Landmark, LayoutDashboard, LifeBuoy, Palette, ScrollText, Server, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** The admin nav as a tree of purpose-grouped sections (T-4005 D1). Items hold ids; labels come from the `shell` namespace. */
export type NavSectionId = 'overview' | 'commercial' | 'brand' | 'platform';
export type NavLeafId = 'overview' | 'plans' | 'partners' | 'branding' | 'platformUsers' | 'supportAccess' | 'audit' | 'dataRetention' | 'gstRules';
/** The placeholder modules (each has `dashboard:modules.<id>.*` copy). */
export type PlaceholderModule = Exclude<NavLeafId, 'overview' | 'dataRetention' | 'gstRules' | 'branding' | 'audit' | 'partners' | 'platformUsers' | 'supportAccess'>;

export interface NavLeaf {
  id: NavLeafId;
  path: string;
  icon: LucideIcon;
  /** Hidden unless the session holds this permission (fail closed). Convenience only; the server decides. */
  permission?: string;
  /** Hidden from a partner's people, who share the portal and hold some of the same permissions. */
  platformOnly?: boolean;
}

export interface NavSection {
  id: NavSectionId;
  icon: LucideIcon;
  /** A single bare link (Overview): no group header and no section crumb. */
  flat?: boolean;
  items: NavLeaf[];
}

/**
 * Admin Portal navigation (HANDOFF §4.3). Platform-admin scope; `RequireAuth` is the gate, and a leaf with `permission` is
 * hidden unless the session holds it (T-4221 D3).
 */
export const NAV_TREE: NavSection[] = [
  {
    id: 'overview',
    icon: LayoutDashboard,
    flat: true,
    items: [{ id: 'overview', path: '/', icon: LayoutDashboard }],
  },
  {
    id: 'commercial',
    icon: Wallet,
    items: [
      { id: 'plans', path: '/plans', icon: Wallet },
      { id: 'partners', path: '/partners', icon: Handshake, permission: 'company.view' },
    ],
  },
  {
    id: 'brand',
    icon: Palette,
    items: [{ id: 'branding', path: '/branding', icon: Palette, permission: 'branding.view' }],
  },
  {
    id: 'platform',
    icon: Server,
    items: [
      { id: 'platformUsers', path: '/platform-users', icon: Users, permission: 'users.view', platformOnly: true },
      { id: 'supportAccess', path: '/support-access', icon: LifeBuoy, permission: 'tasks.view', platformOnly: true },
      { id: 'audit', path: '/audit', icon: ScrollText, permission: 'audit.view' },
      { id: 'dataRetention', path: '/data-retention', icon: HardDrive, permission: 'settings.view' },
      { id: 'gstRules', path: '/gst-rules', icon: Landmark, permission: 'settings.view' },
    ],
  },
];

export interface NavMatch {
  section: NavSection;
  leaf: NavLeaf;
  /** The part of the pathname after the leaf's path. */
  rest: string;
}

/** The leaf whose path is the longest prefix of `pathname`, or null. */
export function matchNavLeaf(pathname: string): NavMatch | null {
  let best: NavMatch | null = null;
  for (const section of NAV_TREE) {
    for (const leaf of section.items) {
      const exact = pathname === leaf.path;
      const prefix = leaf.path !== '/' && pathname.startsWith(`${leaf.path}/`);
      if (!exact && !prefix) continue;
      if (best === null || leaf.path.length > best.leaf.path.length) {
        best = { section, leaf, rest: pathname.slice(leaf.path.length) };
      }
    }
  }
  return best;
}

/** The icon of each leaf, for pages that show a module outside the sidebar. */
export const LEAF_ICON: Record<NavLeafId, LucideIcon> = Object.fromEntries(
  NAV_TREE.flatMap((section) => section.items.map((leaf) => [leaf.id, leaf.icon] as const)),
) as Record<NavLeafId, LucideIcon>;
