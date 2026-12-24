import type { PoolClient } from 'pg';

/**
 * T-1307 / T-2301: data access for `brands` (migrations 0024, 0039). Brand tokens are not tenant data (RLS: read for all),
 * so visibility for a partner admin is decided in the service; the update policy additionally limits partner scope
 * to its own row at the database level.
 */
export interface BrandRow {
  id: string;
  partnerId: string | null;
  isPlatformDefault: boolean;
  name: string;
  brand: unknown;
  version: number;
  status: 'active' | 'archived';
  supportEmail: string | null;
  supportPhone: string | null;
  supportUrl: string | null;
  emailSenderName: string | null;
  emailFooter: string | null;
  pdfFooter: string | null;
  showPoweredBy: boolean;
  logoSourcePath: string | null;
  logoFileKey: string | null;
  logoContentType: string | null;
  logoSha256: string | null;
  faviconFileKey: string | null;
  faviconContentType: string | null;
  faviconSha256: string | null;
  createdAt: Date;
  updatedAt: Date;
  partnerName: string | null;
  partnerSlug: string | null;
  partnerActive: boolean;
  /** T-5601: the partner's own web address, once connected. */
  customHost: string | null;
  updatedByName: string | null;
}

interface BrandDbRow {
  id: string;
  partner_id: string | null;
  is_platform_default: boolean;
  name: string;
  brand: unknown;
  version: number;
  status: 'active' | 'archived';
  support_email: string | null;
  support_phone: string | null;
  support_url: string | null;
  email_sender_name: string | null;
  email_footer: string | null;
  pdf_footer: string | null;
  show_powered_by: boolean;
  logo_source_path: string | null;
  logo_file_key: string | null;
  logo_content_type: string | null;
  logo_sha256: string | null;
  favicon_file_key: string | null;
  favicon_content_type: string | null;
  favicon_sha256: string | null;
  created_at: Date;
  updated_at: Date;
  partner_name: string | null;
  partner_slug: string | null;
  partner_active: boolean | null;
  custom_host: string | null;
  updated_by_name: string | null;
}

const SELECT = `SELECT b.id, b.partner_id, b.is_platform_default, b.name, b.brand, b.version, b.status,
  b.support_email, b.support_phone, b.support_url, b.email_sender_name, b.email_footer, b.pdf_footer, b.show_powered_by,
  b.logo_source_path, b.logo_file_key, b.logo_content_type, b.logo_sha256,
  b.favicon_file_key, b.favicon_content_type, b.favicon_sha256, b.created_at, b.updated_at,
  p.name AS partner_name, p.slug AS partner_slug, p.status = 'active' AS partner_active, d.hostname AS custom_host, u.full_name AS updated_by_name
  FROM brands b
  LEFT JOIN partners p ON p.id = b.partner_id
  LEFT JOIN partner_domains d ON d.partner_id = b.partner_id AND d.connected_at IS NOT NULL
  LEFT JOIN users u ON u.id = b.updated_by`;

const map = (r: BrandDbRow): BrandRow => ({
  id: r.id,
  partnerId: r.partner_id,
  isPlatformDefault: r.is_platform_default,
  name: r.name,
  brand: r.brand,
  version: r.version,
  status: r.status,
  supportEmail: r.support_email,
  supportPhone: r.support_phone,
  supportUrl: r.support_url,
  emailSenderName: r.email_sender_name,
  emailFooter: r.email_footer,
  pdfFooter: r.pdf_footer,
  showPoweredBy: r.show_powered_by,
  logoSourcePath: r.logo_source_path,
  logoFileKey: r.logo_file_key,
  logoContentType: r.logo_content_type,
  logoSha256: r.logo_sha256,
  faviconFileKey: r.favicon_file_key,
  faviconContentType: r.favicon_content_type,
  faviconSha256: r.favicon_sha256,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  partnerName: r.partner_name,
  partnerSlug: r.partner_slug,
  partnerActive: r.partner_active ?? false,
  customHost: r.custom_host,
  updatedByName: r.updated_by_name,
});

export async function findByPartnerId(client: PoolClient, partnerId: string): Promise<BrandRow | null> {
  const { rows } = await client.query<BrandDbRow>(`${SELECT} WHERE b.partner_id = $1`, [partnerId]);
  return rows[0] ? map(rows[0]) : null;
}

export async function findPlatformDefault(client: PoolClient): Promise<BrandRow | null> {
  const { rows } = await client.query<BrandDbRow>(`${SELECT} WHERE b.is_platform_default`);
  return rows[0] ? map(rows[0]) : null;
}

export async function findById(client: PoolClient, id: string): Promise<BrandRow | null> {
  const { rows } = await client.query<BrandDbRow>(`${SELECT} WHERE b.id = $1`, [id]);
  return rows[0] ? map(rows[0]) : null;
}

export async function list(
  client: PoolClient,
  filter: { status: 'active' | 'archived' | 'all'; q: string | undefined; partnerId: string | null },
): Promise<BrandRow[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.status !== 'all') {
    args.push(filter.status);
    where.push(`b.status = $${args.length}`);
  }
  if (filter.q) {
    args.push(`%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`b.name ILIKE $${args.length}`);
  }
  if (filter.partnerId) {
    args.push(filter.partnerId);
    where.push(`b.partner_id = $${args.length}`);
  }
  const { rows } = await client.query<BrandDbRow>(
    `${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.is_platform_default DESC, lower(b.name), b.id`,
    args,
  );
  return rows.map(map);
}

export async function partnerExists(client: PoolClient, partnerId: string): Promise<boolean> {
  const { rowCount } = await client.query('SELECT 1 FROM partners WHERE id = $1', [partnerId]);
  return (rowCount ?? 0) > 0;
}

export async function partnerTakenBy(client: PoolClient, partnerId: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM brands WHERE partner_id = $1', [partnerId]);
  return rows[0]?.id ?? null;
}

export interface InsertBrand {
  partnerId: string | null;
  name: string;
  brand: unknown;
  emailSenderName: string;
  userId: string;
}

export async function insert(client: PoolClient, input: InsertBrand): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO brands (partner_id, is_platform_default, name, brand, email_sender_name, created_by, updated_by)
     VALUES ($1, false, $2, $3::jsonb, $4, $5, $5) RETURNING id`,
    [input.partnerId, input.name, JSON.stringify(input.brand), input.emailSenderName, input.userId],
  );
  return rows[0]!.id;
}

export interface UpdateProfile {
  name: string;
  brand: unknown;
  supportEmail: string | null;
  supportPhone: string | null;
  supportUrl: string | null;
  emailSenderName: string;
  emailFooter: string | null;
  pdfFooter: string | null;
  showPoweredBy: boolean;
}

/** Optimistic update: returns false when no row matched id + version (stale, or hidden by RLS). */
export async function updateProfile(client: PoolClient, id: string, version: number, p: UpdateProfile, userId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE brands SET name = $3, brand = $4::jsonb, support_email = $5, support_phone = $6, support_url = $7,
       email_sender_name = $8, email_footer = $9, pdf_footer = $10, show_powered_by = $11,
       version = version + 1, updated_at = now(), updated_by = $12
     WHERE id = $1 AND version = $2`,
    [id, version, p.name, JSON.stringify(p.brand), p.supportEmail, p.supportPhone, p.supportUrl, p.emailSenderName, p.emailFooter, p.pdfFooter, p.showPoweredBy, userId],
  );
  return (rowCount ?? 0) > 0;
}

export async function updatePartner(client: PoolClient, id: string, version: number, partnerId: string | null, userId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE brands SET partner_id = $3, version = version + 1, updated_at = now(), updated_by = $4 WHERE id = $1 AND version = $2`,
    [id, version, partnerId, userId],
  );
  return (rowCount ?? 0) > 0;
}

export async function updateStatus(client: PoolClient, id: string, version: number, status: 'active' | 'archived', userId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE brands SET status = $3, version = version + 1, updated_at = now(), updated_by = $4 WHERE id = $1 AND version = $2`,
    [id, version, status, userId],
  );
  return (rowCount ?? 0) > 0;
}

export interface AssetUpdate {
  kind: 'logo' | 'favicon';
  fileKey: string | null;
  contentType: string | null;
  sha256: string | null;
  /** Logo only: the brand JSON with `logo` rewritten, and the remembered pre-upload path. */
  brand?: unknown;
  logoSourcePath?: string | null;
}

/** Asset writes bump the version but are not guarded by it (the file is the intent); returns false if RLS hid the row. */
export async function updateAsset(client: PoolClient, id: string, a: AssetUpdate, userId: string): Promise<boolean> {
  const sets: string[] = [];
  const args: unknown[] = [id, userId];
  const add = (column: string, value: unknown, cast = ''): void => {
    args.push(value);
    sets.push(`${column} = $${args.length}${cast}`);
  };
  if (a.kind === 'logo') {
    add('logo_file_key', a.fileKey);
    add('logo_content_type', a.contentType);
    add('logo_sha256', a.sha256);
    if (a.brand !== undefined) add('brand', JSON.stringify(a.brand), '::jsonb');
    if (a.logoSourcePath !== undefined) add('logo_source_path', a.logoSourcePath);
  } else {
    add('favicon_file_key', a.fileKey);
    add('favicon_content_type', a.contentType);
    add('favicon_sha256', a.sha256);
  }
  const { rowCount } = await client.query(
    `UPDATE brands SET ${sets.join(', ')}, version = version + 1, updated_at = now(), updated_by = $2 WHERE id = $1`,
    args,
  );
  return (rowCount ?? 0) > 0;
}
