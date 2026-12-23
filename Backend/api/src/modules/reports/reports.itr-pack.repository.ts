import type { ItrPackExportView } from '@books/shared';
import type { PoolClient } from 'pg';

/** `itr_pack_exports` SQL (T-2005): an append-only record of who took which version. Explicit company on top of forced RLS. */
export async function insertExport(
  client: PoolClient,
  e: { id: string; companyId: string; financialYearId: string; provisional: boolean; sections: string[]; sha256: string; bytes: number; userId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO itr_pack_exports (id, company_id, financial_year_id, provisional, sections, sha256, bytes, exported_by)
     VALUES ($1, $2, $3, $4, $5::text[], $6, $7, $8)`,
    [e.id, e.companyId, e.financialYearId, e.provisional, e.sections, e.sha256, e.bytes, e.userId],
  );
}

export async function listExports(client: PoolClient, companyId: string, financialYearId: string, limit: number): Promise<ItrPackExportView[]> {
  const { rows } = await client.query<{ id: string; provisional: boolean; sections: string[]; sha256: string; bytes: number; exported_at: Date; name: string | null }>(
    `SELECT e.id, e.provisional, e.sections, e.sha256, e.bytes, e.exported_at, u.full_name AS name
       FROM itr_pack_exports e LEFT JOIN users u ON u.id = e.exported_by
      WHERE e.company_id = $1 AND e.financial_year_id = $2 ORDER BY e.exported_at DESC, e.id LIMIT $3`,
    [companyId, financialYearId, limit],
  );
  return rows.map((r) => ({
    id: r.id, provisional: r.provisional, sections: r.sections, sha256: r.sha256, bytes: r.bytes,
    exportedAt: r.exported_at.toISOString(), exportedByName: r.name ?? '',
  }));
}
