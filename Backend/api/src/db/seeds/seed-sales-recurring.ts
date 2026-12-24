import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as recurringRepo from '../../modules/sales/sales.recurring.repository.js';
import * as scan from '../../modules/sales/sales.recurring.scan.js';
import * as recurring from '../../modules/sales/sales.recurring.service.js';
import type { SalesCtx } from '../../modules/sales/sales.types.js';
import * as settings from '../../modules/settings/settings.service.js';

/**
 * T-1306: demo recurring invoices for Company A, written through service functions in a widened
 * (platform) session on the owner connection, like `seed-inventory.ts`.
 *
 *   - `recurring_invoices` switched on (Q-SET-03 A leaves it off for a new company);
 *   - "Office rent - Sharma Traders": monthly, started about three months ago, so the first scan
 *     creates exactly three drafts (dated their scheduled days) and sets the next run in the future;
 *   - "Legacy support - Sharma Traders": monthly, due, but its item was deactivated after setup, so
 *     it is paused with `generation_failed` (nothing generated);
 *   - "Yearly AMC - Sharma Traders": yearly, starting on the 1st of next month.
 *
 * Idempotent: each profile is looked up by name and skipped once it exists; the customer, items and
 * the feature switch are created only when missing. The seed generates no invoice itself: the worker's
 * start-up scan does (AC 2).
 */
const OWNER = 'business-owner';
const NAMES = { rent: 'Office rent - Sharma Traders', legacy: 'Legacy support - Sharma Traders', amc: 'Yearly AMC - Sharma Traders' } as const;

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** `date` plus `months`, the day clamped to the target month's length. */
function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const ty = Math.floor(index / 12);
  const tm = (index % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let result: T;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      result = await work(client);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      takeAfterCommit(client);
      throw err;
    }
    for (const action of takeAfterCommit(client)) await action();
  } finally {
    client.release();
  }
  return result;
}

export async function seedSalesRecurringDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const company = await pool.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
  const companyId = company.rows[0]?.id;
  if (!companyId) throw new Error('Seed sales recurring: "Demo Company A" was not found; run the demo seed first.');
  const userId = await userIdOf(db, OWNER);
  const actor = { userId };

  const ctxOf = (client: PoolClient): SalesCtx => ({
    client,
    companyId,
    actor,
    via: { scopeType: 'company', scopeId: companyId },
    permissions: new Set<PermissionKey>(permissionsForRole(OWNER)),
  });

  const setup = await inTransaction(pool, async (client) => {
    const view = await settings.getSettings({ client, companyId, actor });
    if (!view.features.find((f) => f.key === 'recurring_invoices')?.enabled) {
      await settings.putFeatures({ client, companyId, actor }, { expectedVersion: view.version, features: [{ key: 'recurring_invoices', enabled: true }] });
    }
    const today = (await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`)).rows[0]!.d;

    let customer = (await client.query<{ id: string }>('SELECT id FROM parties WHERE company_id = $1 AND name = $2', [companyId, 'Sharma Traders'])).rows[0]?.id;
    customer ??= (await masters.createParty(client, companyId, { name: 'Sharma Traders', partyType: 'customer', stateCode: '27', creditDays: 15 }, actor)).id;

    const rate18 = (await client.query<{ id: string }>(`SELECT id FROM tax_rates WHERE company_id = $1 AND rate = 18 AND status = 'active' ORDER BY created_at LIMIT 1`, [companyId])).rows[0]?.id;
    const item = async (name: string): Promise<string> => {
      const found = (await client.query<{ id: string }>('SELECT id FROM items WHERE company_id = $1 AND name = $2', [companyId, name])).rows[0]?.id;
      if (found) return found;
      return (await masters.createItem(client, companyId, { name, itemType: 'service', unit: 'NOS', ...(rate18 ? { taxRateId: rate18 } : {}) }, actor)).id;
    };
    return { today, customer, rentItem: await item('Office Rent'), legacyItem: await item('Legacy Support Plan'), amcItem: await item('Annual Maintenance Contract') };
  });

  const { today, customer } = setup;
  const template = (itemId: string, rate: string) => ({ customerId: customer, dueDays: 10, lines: [{ itemId, quantity: '1', rate }] });
  let created = 0;

  // Started "three months ago" plus a day: three scheduled dates fall on or before today, the fourth does not.
  const rentStart = addDays(addMonths(today, -3), 1);
  created += await inTransaction(pool, async (client) => {
    if (await recurringRepo.findIdByName(client, companyId, NAMES.rent)) return 0;
    await recurring.create(ctxOf(client), {
      name: NAMES.rent,
      template: template(setup.rentItem, '25000'),
      schedule: { unit: 'month', every: 1, startDate: rentStart },
    });
    return 1;
  });

  const amcStart = `${addMonths(today, 1).slice(0, 8)}01`;
  created += await inTransaction(pool, async (client) => {
    if (await recurringRepo.findIdByName(client, companyId, NAMES.amc)) return 0;
    await recurring.create(ctxOf(client), {
      name: NAMES.amc,
      template: template(setup.amcItem, '60000'),
      schedule: { unit: 'year', every: 1, startDate: amcStart },
    });
    return 1;
  });

  // The paused one: created while the item is active, then the item is deactivated, then the scan's own
  // per-profile run pauses it (generation_failed, nothing generated).
  const legacy = await inTransaction(pool, async (client) => {
    if (await recurringRepo.findIdByName(client, companyId, NAMES.legacy)) return null;
    const view = await recurring.create(ctxOf(client), {
      name: NAMES.legacy,
      template: template(setup.legacyItem, '8000'),
      schedule: { unit: 'month', every: 1, startDate: addDays(addMonths(today, -1), 1) },
    });
    await masters.setItemStatus(client, companyId, setup.legacyItem, 'inactive', actor);
    return view.id;
  });
  if (legacy) {
    await scan.processProfile(pool, { id: legacy, companyId, ownerUserId: userId });
    created += 1;
  }
  return { documents: created };
}
