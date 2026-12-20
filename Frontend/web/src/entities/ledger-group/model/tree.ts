import type { LedgerGroupResponse } from '@books/shared';

export interface LedgerGroupTreeNode {
  group: LedgerGroupResponse;
  children: LedgerGroupTreeNode[];
  depth: number;
  /** `parentId` is set but no row in the flat list has that id — shown at the root with a warning icon rather than silently dropped. */
  isOrphan: boolean;
}

/**
 * Builds a tree from the flat `GET /masters/ledger-groups` list. An orphan
 * (a `parentId` that isn't any row's `id` — should not happen server-side,
 * but the UI must not crash or silently drop the row if it ever does) is
 * rendered at the root instead.
 */
export function buildLedgerGroupTree(groups: readonly LedgerGroupResponse[]): LedgerGroupTreeNode[] {
  const byId = new Map(groups.map((g) => [g.id, g] as const));
  const childrenOf = new Map<string, LedgerGroupResponse[]>();
  const roots: LedgerGroupResponse[] = [];
  const orphanIds = new Set<string>();

  for (const group of groups) {
    if (group.parentId && byId.has(group.parentId)) {
      const list = childrenOf.get(group.parentId) ?? [];
      list.push(group);
      childrenOf.set(group.parentId, list);
    } else {
      roots.push(group);
      if (group.parentId && !byId.has(group.parentId)) {
        orphanIds.add(group.id);
      }
    }
  }

  function build(group: LedgerGroupResponse, depth: number): LedgerGroupTreeNode {
    const children = (childrenOf.get(group.id) ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((child) => build(child, depth + 1));
    return { group, children, depth, isOrphan: orphanIds.has(group.id) };
  }

  return roots
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((group) => build(group, 0));
}

/** Flattens a tree back into visit order (pre-order), for keyboard navigation over only the currently-visible rows. */
export function flattenVisibleTree(
  nodes: readonly LedgerGroupTreeNode[],
  expanded: ReadonlySet<string>,
): LedgerGroupTreeNode[] {
  const result: LedgerGroupTreeNode[] = [];
  function visit(list: readonly LedgerGroupTreeNode[]) {
    for (const node of list) {
      result.push(node);
      if (node.children.length > 0 && expanded.has(node.group.id)) {
        visit(node.children);
      }
    }
  }
  visit(nodes);
  return result;
}

/** Every ancestor id of every node matching `predicate`, plus the matches themselves — used to keep a search's matches' ancestors visible/expanded. */
export function collectMatchAndAncestorIds(
  groups: readonly LedgerGroupResponse[],
  predicate: (group: LedgerGroupResponse) => boolean,
): Set<string> {
  const byId = new Map(groups.map((g) => [g.id, g] as const));
  const visible = new Set<string>();
  for (const group of groups) {
    if (!predicate(group)) continue;
    let current: LedgerGroupResponse | undefined = group;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      visible.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
  }
  return visible;
}
