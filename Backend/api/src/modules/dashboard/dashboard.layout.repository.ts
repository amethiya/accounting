import type { DashboardName, DashboardWidgetChoice } from '@books/shared';
import type { PoolClient } from 'pg';

/** SQL for `dashboard_layouts` (T-2732). Every statement names the user on top of forced RLS. */

export async function find(client: PoolClient, userId: string, dashboard: DashboardName): Promise<DashboardWidgetChoice<string>[] | null> {
  const { rows } = await client.query<{ widgets: DashboardWidgetChoice<string>[] }>(`SELECT widgets FROM dashboard_layouts WHERE user_id = $1 AND dashboard = $2`, [userId, dashboard]);
  return rows[0]?.widgets ?? null;
}

export async function save(client: PoolClient, userId: string, dashboard: DashboardName, widgets: DashboardWidgetChoice[]): Promise<void> {
  await client.query(
    `INSERT INTO dashboard_layouts (user_id, dashboard, widgets) VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (user_id, dashboard) DO UPDATE SET widgets = excluded.widgets, updated_at = now()`,
    [userId, dashboard, JSON.stringify(widgets)],
  );
}

export async function remove(client: PoolClient, userId: string, dashboard: DashboardName): Promise<void> {
  await client.query(`DELETE FROM dashboard_layouts WHERE user_id = $1 AND dashboard = $2`, [userId, dashboard]);
}
