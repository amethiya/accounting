import type { LedgerGroupResponse } from '@books/shared';

export function buildLedgerGroupIndex(groups: readonly LedgerGroupResponse[]): Map<string, LedgerGroupResponse> {
  return new Map(groups.map((g) => [g.id, g] as const));
}

/** `"Current Assets › Sundry Debtors"` — the full ancestor path for a group id, used by the ledger-group parent `Combobox` and the ledger list's "Group" column. Returns `''` for an id not present in `byId` (an unresolved reference — the caller renders "—"). */
export function ledgerGroupPath(id: string, byId: ReadonlyMap<string, LedgerGroupResponse>): string {
  const segments: string[] = [];
  let current = byId.get(id);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    segments.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return segments.join(' › ');
}

/** Every descendant id of `rootId` (not including `rootId` itself) — the ledger-group parent picker must exclude the group itself and all of these, or the edit would create a cycle. */
export function collectDescendantIds(rootId: string, groups: readonly LedgerGroupResponse[]): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const group of groups) {
    if (group.parentId) {
      const list = childrenOf.get(group.parentId) ?? [];
      list.push(group.id);
      childrenOf.set(group.parentId, list);
    }
  }
  const result = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    for (const childId of childrenOf.get(current) ?? []) {
      if (!result.has(childId)) {
        result.add(childId);
        stack.push(childId);
      }
    }
  }
  return result;
}
