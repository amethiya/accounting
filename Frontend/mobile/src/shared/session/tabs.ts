import { hasPortalLook } from '@books/shared';

export type Tab = 'index' | 'papers' | 'approvals' | 'bills' | 'reports' | 'tasks' | 'account';

/** Five at most, chosen by who is signed in. What has no tab is one press away on Home. */
export function shownTabs(kind: 'firm' | 'company' | undefined, can: (permission: string) => boolean): Set<Tab> {
  const papers: Tab[] = can('portal.view') ? ['papers'] : [];
  if (kind === 'firm') return new Set<Tab>(['index', ...papers, 'approvals', ...(can('tasks.view') ? (['tasks'] as const) : []), 'account']);
  const bills: Tab[] = can('purchase.view') || can('sales.view') ? ['bills'] : [];
  // A customer of an accountant has nothing to approve here, and reads reports instead.
  return new Set<Tab>(['index', ...papers, hasPortalLook(can) ? 'reports' : 'approvals', ...bills, 'account']);
}
