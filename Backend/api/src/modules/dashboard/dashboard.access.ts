import type { DashboardTileKey } from '@books/shared';

import type { DashboardCaller, VisibleTiles } from './dashboard.types.js';
import { PROFIT_FIGURE_KEYS, type PermissionKey } from '../../db/seeds/permission-matrix.js';
import { REPORT_ACCESS } from '../reports/reports.access.js';

/**
 * T-2701 D2 - THE one place that decides which dashboard tile a caller sees. Each list is an ALL-OF set derived
 * from the report the tile drills into, so a role sees on the dashboard exactly what it may see in reports.
 * Nothing here grants anything. Later tiles (T-2702, T-2703) add rows.
 */
const viewOf = (key: keyof typeof REPORT_ACCESS): PermissionKey[] => [...REPORT_ACCESS[key].view];

export const TILE_ACCESS: Record<DashboardTileKey, PermissionKey[]> = {
  sales: viewOf('sales_register'),
  purchases: viewOf('purchase_register'),
  expenses: viewOf('expense_register'),
  receivables: viewOf('receivables'),
  payables: viewOf('payables'),
  cashBank: [...new Set<PermissionKey>([...viewOf('cash_book'), ...PROFIT_FIGURE_KEYS])],
  trendSales: viewOf('sales_register'),
  trendPurchases: viewOf('purchase_register'),
  trendExpenses: viewOf('expense_register'),
  // T-2702: top lists and alerts. Each row is the report the tile drills into; the alerts use the module's own view key.
  topCustomers: viewOf('sales_register'),
  topItems: viewOf('sales_register'),
  topSuppliers: viewOf('purchase_register'),
  expenseCategories: viewOf('expense_register'),
  overdueReceivables: viewOf('receivables'),
  overduePayables: viewOf('payables'),
  dueThisWeekReceivable: viewOf('receivables'),
  dueThisWeekPayable: viewOf('payables'),
  lowStock: ['inventory.view'],
  unreconciledBankLines: ['banking.view'],
  unassignedStatementLines: ['statement.view'],
};

/** Fail-closed: a tile with no row, or any missing key, is not visible. */
export function canSeeTile(caller: DashboardCaller, tile: DashboardTileKey): boolean {
  const needed = TILE_ACCESS[tile] as PermissionKey[] | undefined;
  if (!needed || needed.length === 0) return false;
  return needed.every((k) => caller.permissions.has(k));
}

export function visibleTiles(caller: DashboardCaller): VisibleTiles {
  return new Set((Object.keys(TILE_ACCESS) as DashboardTileKey[]).filter((t) => canSeeTile(caller, t)));
}

/** T-2731: a chart shows what these reports show, so it needs the view keys of every one of them. */
export function canSeeReports(caller: DashboardCaller, ...reports: [keyof typeof REPORT_ACCESS, ...(keyof typeof REPORT_ACCESS)[]]): boolean {
  return reports.every((r) => REPORT_ACCESS[r].view.length > 0 && REPORT_ACCESS[r].view.every((k) => caller.permissions.has(k)));
}
