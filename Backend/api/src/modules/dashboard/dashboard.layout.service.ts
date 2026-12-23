import {
  DEFAULT_DASHBOARD_LAYOUT,
  resolveDashboardLayout,
  type DashboardLayoutView,
  type DashboardName,
  type DashboardWidgetChoice,
  type DashboardWidgetKey,
  type UpdateDashboardLayoutBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './dashboard.layout.repository.js';

/** T-2732 - which cards the signed-in person sees, and in which order. Holds no figures, so it needs no permission key. */
interface LayoutCtx {
  client: PoolClient;
  userId: string;
}

const standardOf = (dashboard: DashboardName): DashboardWidgetChoice[] => DEFAULT_DASHBOARD_LAYOUT[dashboard];

export async function getLayout(ctx: LayoutCtx, dashboard: DashboardName): Promise<DashboardLayoutView> {
  const saved = await repo.find(ctx.client, ctx.userId, dashboard);
  return { widgets: resolveDashboardLayout<DashboardWidgetKey>(standardOf(dashboard), saved ?? []), isStandard: saved === null };
}

/** Cards of another dashboard and repeats are dropped; an empty list puts the standard dashboard back. */
export async function saveLayout(ctx: LayoutCtx, dashboard: DashboardName, body: UpdateDashboardLayoutBody): Promise<DashboardLayoutView> {
  const unique = body.widgets.filter((w, i, all) => all.findIndex((x) => x.key === w.key) === i);
  if (unique.length === 0) await repo.remove(ctx.client, ctx.userId, dashboard);
  else await repo.save(ctx.client, ctx.userId, dashboard, resolveDashboardLayout<DashboardWidgetKey>(standardOf(dashboard), unique));
  return getLayout(ctx, dashboard);
}
