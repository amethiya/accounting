import type { PoolClient } from 'pg';

/** T-5601: data access for `partner_domains` (migration 0104): one own web address per partner. */
export interface PartnerDomainRow {
  partnerId: string;
  hostname: string;
  token: string;
  ownerFound: boolean;
  routeFound: boolean;
  connectedAt: Date | null;
  lastCheckedAt: Date | null;
  failedChecks: number;
}

const COLUMNS = `partner_id AS "partnerId", hostname, token, owner_found AS "ownerFound", route_found AS "routeFound",
  connected_at AS "connectedAt", last_checked_at AS "lastCheckedAt", failed_checks AS "failedChecks"`;

export async function find(client: PoolClient, partnerId: string, lock = false): Promise<PartnerDomainRow | null> {
  const { rows } = await client.query<PartnerDomainRow>(`SELECT ${COLUMNS} FROM partner_domains WHERE partner_id = $1${lock ? ' FOR UPDATE' : ''}`, [partnerId]);
  return rows[0] ?? null;
}

/** The ACTIVE partner whose connected address this is. */
export async function findActivePartnerIdByHost(client: PoolClient, hostname: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT p.id FROM partner_domains d JOIN partners p ON p.id = d.partner_id
     WHERE d.hostname = $1 AND d.connected_at IS NOT NULL AND p.status = 'active'`,
    [hostname],
  );
  return rows[0]?.id ?? null;
}

export async function connectedElsewhere(client: PoolClient, hostname: string, partnerId: string): Promise<boolean> {
  const { rowCount } = await client.query('SELECT 1 FROM partner_domains WHERE hostname = $1 AND connected_at IS NOT NULL AND partner_id <> $2', [hostname, partnerId]);
  return (rowCount ?? 0) > 0;
}

export async function connectedHosts(client: PoolClient, partnerIds: string[]): Promise<Map<string, string>> {
  if (partnerIds.length === 0) return new Map();
  const { rows } = await client.query<{ partner_id: string; hostname: string }>(
    'SELECT partner_id, hostname FROM partner_domains WHERE connected_at IS NOT NULL AND partner_id = ANY($1::uuid[])',
    [partnerIds],
  );
  return new Map(rows.map((r) => [r.partner_id, r.hostname]));
}

/** A new or changed address starts again from "waiting", with a new token. */
export async function put(client: PoolClient, partnerId: string, hostname: string, token: string, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO partner_domains (partner_id, hostname, token, created_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (partner_id) DO UPDATE SET hostname = EXCLUDED.hostname, token = EXCLUDED.token, created_by = EXCLUDED.created_by,
       owner_found = false, route_found = false, connected_at = NULL, last_checked_at = NULL, failed_checks = 0, created_at = now(), updated_at = now()`,
    [partnerId, hostname, token, userId],
  );
}

export async function saveCheck(
  client: PoolClient,
  partnerId: string,
  r: { ownerFound: boolean; routeFound: boolean; connected: boolean; failedChecks: number },
): Promise<void> {
  await client.query(
    `UPDATE partner_domains SET owner_found = $2, route_found = $3, failed_checks = $4, last_checked_at = now(), updated_at = now(),
       connected_at = CASE WHEN $5 THEN coalesce(connected_at, now()) END
     WHERE partner_id = $1`,
    [partnerId, r.ownerFound, r.routeFound, r.failedChecks, r.connected],
  );
}

export async function remove(client: PoolClient, partnerId: string): Promise<void> {
  await client.query('DELETE FROM partner_domains WHERE partner_id = $1', [partnerId]);
}

/** Connected addresses once a day; ones still waiting every hour, for their first two weeks. */
export async function dueForCheck(client: PoolClient): Promise<string[]> {
  const { rows } = await client.query<{ partner_id: string }>(
    `SELECT partner_id FROM partner_domains
     WHERE (connected_at IS NOT NULL AND (last_checked_at IS NULL OR last_checked_at < now() - interval '23 hours'))
        OR (connected_at IS NULL AND created_at > now() - interval '14 days')
     ORDER BY last_checked_at NULLS FIRST LIMIT 500`,
  );
  return rows.map((r) => r.partner_id);
}
