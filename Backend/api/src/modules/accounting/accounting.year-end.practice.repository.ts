import type { CompanyEntityType } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * SQL for the practice year-end board (T-2006). Read-only, on top of the RLS firm branches (0042). It names only status
 * columns: no profit, snapshot or appropriation is ever selected here.
 */

export interface BoardScope {
  firmId: string;
  userId: string;
  staffOnly: boolean;
}

export interface YearEndClientRow {
  companyId: string;
  name: string;
  pan: string | null;
  entityType: CompanyEntityType | null;
  startMonth: number;
  financialYearId: string | null;
  fyLabel: string | null;
  closedAt: string | null;
  closedByName: string | null;
  finalPackAt: string | null;
  finalPackBy: string | null;
  provisionalPackAt: string | null;
  provisionalPackBy: string | null;
  lastActivityAt: string | null;
}

export async function listClients(client: PoolClient, s: BoardScope, startYear: number): Promise<YearEndClientRow[]> {
  const { rows } = await client.query<{
    id: string; name: string; pan: string | null; entity_type: CompanyEntityType | null; start_month: number; fy_id: string | null; label: string | null;
    closed_at: Date | null; closed_by: string | null; final_at: Date | null; final_by: string | null; prov_at: Date | null; prov_by: string | null; last_activity: Date | null;
  }>(
    `SELECT c.id, c.name, c.pan, c.entity_type, c.financial_year_start_month AS start_month, fy.id AS fy_id, fy.label,
            cl.closed_at, cu.full_name AS closed_by,
            fin.exported_at AS final_at, fin.full_name AS final_by, prov.exported_at AS prov_at, prov.full_name AS prov_by,
            GREATEST(
              (SELECT max(GREATEST(x.closed_at, x.reopened_at)) FROM financial_year_closings x WHERE x.company_id = c.id AND x.financial_year_id = fy.id),
              (SELECT max(p.exported_at) FROM itr_pack_exports p WHERE p.company_id = c.id AND p.financial_year_id = fy.id)
            ) AS last_activity
       FROM ca_firm_clients e
       JOIN companies c ON c.id = e.company_id
       LEFT JOIN financial_years fy ON fy.company_id = c.id AND fy.start_date = make_date($2::int, c.financial_year_start_month, 1)
       LEFT JOIN financial_year_closings cl ON cl.company_id = c.id AND cl.financial_year_id = fy.id AND cl.status = 'closed'
       LEFT JOIN users cu ON cu.id = cl.closed_by
       LEFT JOIN LATERAL (
         SELECT p.exported_at, u.full_name FROM itr_pack_exports p JOIN users u ON u.id = p.exported_by
          WHERE p.company_id = c.id AND p.financial_year_id = fy.id AND NOT p.provisional AND p.exported_at >= cl.closed_at
          ORDER BY p.exported_at DESC LIMIT 1) fin ON true
       LEFT JOIN LATERAL (
         SELECT p.exported_at, u.full_name FROM itr_pack_exports p JOIN users u ON u.id = p.exported_by
          WHERE p.company_id = c.id AND p.financial_year_id = fy.id AND p.provisional
          ORDER BY p.exported_at DESC LIMIT 1) prov ON true
      WHERE e.ca_firm_id = $1::uuid AND e.status = 'active'
        AND ($3::uuid IS NULL OR EXISTS (
              SELECT 1 FROM ca_firm_client_staff st WHERE st.user_id = $3::uuid AND st.ca_firm_id = $1::uuid AND st.company_id = c.id))
      ORDER BY lower(c.name), c.id`,
    [s.firmId, startYear, s.staffOnly ? s.userId : null],
  );
  return rows.map((r) => ({
    companyId: r.id,
    name: r.name,
    pan: r.pan,
    entityType: r.entity_type,
    startMonth: r.start_month,
    financialYearId: r.fy_id,
    fyLabel: r.label,
    closedAt: r.closed_at?.toISOString() ?? null,
    closedByName: r.closed_by,
    finalPackAt: r.final_at?.toISOString() ?? null,
    finalPackBy: r.final_by,
    provisionalPackAt: r.prov_at?.toISOString() ?? null,
    provisionalPackBy: r.prov_by,
    lastActivityAt: r.last_activity?.toISOString() ?? null,
  }));
}
