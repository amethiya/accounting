import {
  BookUser, Building2, Cable, ChartNoAxesColumn, DatabaseBackup, Handshake, HardDrive, Inbox, Landmark, LayoutDashboard, LifeBuoy, Palette, ScrollText, Server, Sparkles, UserSearch, Users, Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** The admin nav as a tree of purpose-grouped sections (T-4005 D1). Items hold ids; labels come from the `shell` namespace. */
export type NavSectionId = 'overview' | 'customers' | 'commercial' | 'brand' | 'platform';
export type NavLeafId = 'overview' | 'firms' | 'businesses' | 'users' | 'usage' | 'plans' | 'partners' | 'websiteLeads' | 'branding' | 'platformUsers' | 'supportAccess' | 'audit' | 'dataRetention' | 'backups' | 'gstRules' | 'gstConnection' | 'ai';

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
    id: 'customers',
    icon: BookUser,
    items: [
      { id: 'firms', path: '/firms', icon: BookUser, permission: 'company.view', platformOnly: true },
      { id: 'businesses', path: '/businesses', icon: Building2, permission: 'company.view', platformOnly: true },
      { id: 'users', path: '/users', icon: UserSearch, permission: 'users.view', platformOnly: true },
      { id: 'usage', path: '/usage', icon: ChartNoAxesColumn, permission: 'audit.view', platformOnly: true },
    ],
  },
  {
    id: 'commercial',
    icon: Wallet,
    items: [
      { id: 'plans', path: '/plans', icon: Wallet, permission: 'plans.view' },
      { id: 'partners', path: '/partners', icon: Handshake, permission: 'company.view' },
      { id: 'websiteLeads', path: '/website-leads', icon: Inbox, permission: 'tasks.view' },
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
      { id: 'ai', path: '/ai', icon: Sparkles, permission: 'settings.view', platformOnly: true },
      { id: 'supportAccess', path: '/support-access', icon: LifeBuoy, permission: 'tasks.view', platformOnly: true },
      { id: 'audit', path: '/audit', icon: ScrollText, permission: 'audit.view' },
      { id: 'dataRetention', path: '/data-retention', icon: HardDrive, permission: 'settings.view' },
      { id: 'backups', path: '/backups', icon: DatabaseBackup, permission: 'settings.view', platformOnly: true },
      { id: 'gstRules', path: '/gst-rules', icon: Landmark, permission: 'settings.view' },
      { id: 'gstConnection', path: '/gst-connection', icon: Cable, permission: 'settings.view', platformOnly: true },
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
