import { assertBrand } from '@books/theme/core';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';

/**
 * T-1307 D2 / T-2301 D12: the brands table. The platform default comes from the web app's `default.json` and the demo
 * partner's brand from `example-partner.json`, each validated with `assertBrand`. Rows are inserted ONLY when missing
 * (ON CONFLICT DO NOTHING): once a brand can be edited through the API (Q-WL-02 A: the database is the source of truth),
 * a reseed must never wipe a platform or partner edit. A changed JSON file no longer reaches an existing row.
 * Runs in platform scope (the write policies require it).
 */
const BRANDS_DIR = resolve(import.meta.dirname, '../../../../../Frontend/web/src/app/theme/brands');
const DEMO_PARTNER_SLUG = 'demo-partner';

async function loadBrand(file: string): Promise<{ name: string; json: string }> {
  const parsed: unknown = JSON.parse(await readFile(resolve(BRANDS_DIR, file), 'utf8'));
  assertBrand(parsed, file);
  return { name: parsed.name, json: JSON.stringify(parsed) };
}

export async function seedBrands(pool: Pool): Promise<{ brands: number }> {
  const platform = await loadBrand('default.json');
  const partner = await loadBrand('example-partner.json');
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");

    // The platform default: the partial unique index makes ON CONFLICT target it exactly.
    await client.query(
      `INSERT INTO brands (partner_id, is_platform_default, name, brand, email_sender_name, show_powered_by)
       VALUES (NULL, true, $1, $2::jsonb, left($1, 100), false)
       ON CONFLICT DO NOTHING`,
      [platform.name, platform.json],
    );
    count += 1;

    const { rows } = await client.query<{ id: string }>('SELECT id FROM partners WHERE slug = $1', [DEMO_PARTNER_SLUG]);
    if (rows[0]) {
      await client.query(
        `INSERT INTO brands (partner_id, is_platform_default, name, brand, email_sender_name, show_powered_by)
         VALUES ($3, false, $1, $2::jsonb, left($1, 100), false)
         ON CONFLICT DO NOTHING`,
        [partner.name, partner.json, rows[0].id],
      );
      count += 1;
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
  return { brands: count };
}
