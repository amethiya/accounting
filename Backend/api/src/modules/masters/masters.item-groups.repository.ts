import type { ItemGroupKind, ItemGroupResponse } from '@books/shared';
import type { PoolClient } from 'pg';

/** SQL only for `item_groups` (T-6601); every statement is scoped by `company_id` on top of RLS. */
interface DbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: Date;
  updated_at: Date;
  kind: ItemGroupKind;
  name: string;
  item_count: number;
}

const COLUMNS = `id, status, is_system, created_at, updated_at, kind, name,
  (SELECT count(*)::int FROM items i WHERE i.company_id = item_groups.company_id AND (i.group_id = item_groups.id OR i.category_id = item_groups.id)) AS item_count`;

const mapRow = (r: DbRow): ItemGroupResponse => ({
  id: r.id,
  status: r.status,
  isSystem: r.is_system,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  kind: r.kind,
  name: r.name,
  itemCount: r.item_count,
});

export interface ListItemGroupsFilter {
  companyId: string;
  kind: ItemGroupKind | null;
  status: 'active' | 'inactive' | 'all';
  search: string | null;
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'created_at';
  sortDir: 'asc' | 'desc';
}

export async function listItemGroups(client: PoolClient, f: ListItemGroupsFilter): Promise<{ rows: ItemGroupResponse[]; total: number }> {
  const where = `company_id = $1 AND ($2 = 'all' OR status::text = $2) AND ($3::text IS NULL OR name ILIKE '%' || $3 || '%') AND ($4::text IS NULL OR kind = $4)`;
  const params = [f.companyId, f.status, f.search, f.kind];
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM item_groups WHERE ${where}`, params);
  const { rows } = await client.query<DbRow>(
    `SELECT ${COLUMNS} FROM item_groups WHERE ${where} ORDER BY ${f.sortColumn} ${f.sortDir}, id LIMIT $5 OFFSET $6`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize],
  );
  return { rows: rows.map(mapRow), total: Number.parseInt(total.rows[0]?.n ?? '0', 10) };
}

export async function findItemGroupsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<ItemGroupResponse[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<DbRow>(`SELECT ${COLUMNS} FROM item_groups WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return rows.map(mapRow);
}

export async function insertItemGroup(client: PoolClient, companyId: string, kind: ItemGroupKind, name: string): Promise<ItemGroupResponse> {
  const { rows } = await client.query<DbRow>(`INSERT INTO item_groups (company_id, kind, name) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`, [companyId, kind, name]);
  return mapRow(rows[0]!);
}

export async function updateItemGroup(client: PoolClient, companyId: string, id: string, next: { name: string; status: 'active' | 'inactive' }): Promise<ItemGroupResponse | null> {
  const { rows } = await client.query<DbRow>(
    `UPDATE item_groups SET name = $3, status = $4, updated_at = now() WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [companyId, id, next.name, next.status],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}
