import { hasPortalLook } from '@books/shared';

import type { Workspace } from './types';

export type Tab = 'index' | 'papers' | 'approvals' | 'bills' | 'reports' | 'tasks' | 'firms' | 'users' | 'plans' | 'account';

/** Five at most, chosen by who is signed in. What has no tab is one press away on Home. */
export function shownTabs(kind: Workspace['kind'] | undefined, can: (permission: string) => boolean): Set<Tab> {
  if (kind === 'platform') {
    const allowed = [['firms', 'company.view'], ['users', 'users.view'], ['plans', 'plans.view']] as const;
    return new Set<Tab>(['index', ...allowed.filter(([, permission]) => can(permission)).map(([tab]) => tab), 'account']);
  }
  const papers: Tab[] = can('portal.view') ? ['papers'] : [];
  if (kind === 'firm') return new Set<Tab>(['index', ...papers, 'approvals', ...(can('tasks.view') ? (['tasks'] as const) : []), 'account']);
  const bills: Tab[] = can('purchase.view') || can('sales.view') ? ['bills'] : [];
  // A customer of an accountant has nothing to approve here, and reads reports instead.
  return new Set<Tab>(['index', ...papers, hasPortalLook(can) ? 'reports' : 'approvals', ...bills, 'account']);
}

export const mayBill = (can: (permission: string) => boolean): boolean => ['sales.create', 'sales.edit', 'sales.view', 'masters.view'].every(can);
/** Reminders are sent from the list of what customers owe, which is a report over the invoices. */
export const maySeeOwed = (can: (permission: string) => boolean): boolean => ['reports.view', 'sales.view'].every(can);
