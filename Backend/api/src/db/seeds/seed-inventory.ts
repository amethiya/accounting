import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as adjustments from '../../modules/inventory/inventory.adjustments.service.js';
import * as godowns from '../../modules/inventory/inventory.godowns.service.js';
import '../../modules/inventory/inventory.review-adapter.js';
import * as transfers from '../../modules/inventory/inventory.transfers.service.js';
import type { InventoryCtx } from '../../modules/inventory/inventory.types.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as review from '../../modules/review/review.service.js';
import * as settings from '../../modules/settings/settings.service.js';

/**
 * T-1205 D8 — demo inventory and stock-review data, written ENTIRELY through service functions
 * (settings, masters, inventory, the review engine) in a widened (platform) session on the owner
 * connection, like `seed-review.ts`.
 *
 *   Company A (practice, Demo CA Firm): multi_godown on, a second godown "Back Store", opening
 *     stock on three goods items; a posted transfer and a posted adjustment by the Business Owner;
 *     override stock_adjustment = practice; adjustments by demo-store-user: two SUBMITTED (one
 *     would drive stock negative), one RETURNED by demo-ca-manager, one APPROVED.
 *   Company D (internal): multi_godown on, a second godown "Showroom", one goods item with opening
 *     stock, and one transfer submitted by demo-d-accountant awaiting demo-d-owner.
 *
 * Idempotent: each document carries a `[seed-inventory] <key>` narration marker and is skipped once
 * it exists; godowns, items, toggles and the override are created only when missing.
 */

const MARK = '[seed-inventory]';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedInventoryDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed inventory: "${name}" was not found; run the demo and review seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const companyD = await idOf('Demo Company D', 'companies');

  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const ownerA = await actor('business-owner', 'business-owner', { scopeType: 'company', scopeId: companyA });
  const storeA = await actor('store-user', 'store-user', { scopeType: 'company', scopeId: companyA });
  const managerA = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });
  const accountantD = await actor('d-accountant', 'accountant-manager', { scopeType: 'company', scopeId: companyD });
  const ownerD = await actor('d-owner', 'business-owner', { scopeType: 'company', scopeId: companyD });

  let documents = 0;
  documents += await inTransaction(pool, (client) => seedCompanyA(client, companyA, ownerA, storeA, managerA));
  documents += await inTransaction(pool, (client) => seedCompanyD(client, companyD, ownerD, accountantD));
  return { documents };
}

async function inTransaction(pool: Pool, work: (client: PoolClient) => Promise<number>): Promise<number> {
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit and review tables are row-level secured).
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      count = await work(client);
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
  return count;
}

function reviewCtx(client: PoolClient, companyId: string, actor: Actor): review.ReviewCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: actor.via,
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

const inventoryCtx = (client: PoolClient, companyId: string, actor: Actor): InventoryCtx => ({ client, companyId, actor: { userId: actor.userId } });

async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ today: string }>("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS today");
  return rows[0]!.today;
}

async function ensureMultiGodown(client: PoolClient, companyId: string, actor: Actor): Promise<void> {
  const ctx = { client, companyId, actor: { userId: actor.userId } };
  const view = await settings.getSettings(ctx);
  if (view.features.find((f) => f.key === 'multi_godown')?.enabled) return;
  await settings.putFeatures(ctx, { expectedVersion: view.version, features: [{ key: 'multi_godown', enabled: true }] });
}

async function ensureGodown(client: PoolClient, companyId: string, actor: Actor, name: string): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM godowns WHERE company_id = $1 AND name = $2', [companyId, name]);
  if (found.rows[0]) return found.rows[0].id;
  return (await godowns.createGodown(inventoryCtx(client, companyId, actor), { name })).id;
}

async function ensureItem(client: PoolClient, companyId: string, actor: Actor, name: string, openingStock: string, openingStockRate: string): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM items WHERE company_id = $1 AND name = $2', [companyId, name]);
  if (found.rows[0]) return found.rows[0].id;
  const item = await masters.createItem(client, companyId, { name, itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock, openingStockRate }, { userId: actor.userId });
  return item.id;
}

async function exists(client: PoolClient, companyId: string, table: 'stock_transfers' | 'stock_adjustments', narration: string): Promise<boolean> {
  const r = await client.query(`SELECT 1 FROM ${table} WHERE company_id = $1 AND narration = $2`, [companyId, narration]);
  return (r.rowCount ?? 0) > 0;
}

async function seedCompanyA(client: PoolClient, companyId: string, owner: Actor, store: Actor, manager: Actor): Promise<number> {
  const date = await today(client);
  await ensureMultiGodown(client, companyId, owner);
  const back = await ensureGodown(client, companyId, owner, 'Back Store');
  const main = (await client.query<{ id: string }>('SELECT id FROM godowns WHERE company_id = $1 AND is_default', [companyId])).rows[0]!.id;
  const widget = await ensureItem(client, companyId, owner, 'Demo Widget', '100', '50');
  const gadget = await ensureItem(client, companyId, owner, 'Demo Gadget', '60', '120');
  const gizmo = await ensureItem(client, companyId, owner, 'Demo Gizmo', '40', '30');
  const ownerCtx = inventoryCtx(client, companyId, owner);
  const storeCtx = inventoryCtx(client, companyId, store);
  let created = 0;

  // Posted documents first, before the review override exists.
  const transferNote = `${MARK} A1 Stock to the back store`;
  if (!(await exists(client, companyId, 'stock_transfers', transferNote))) {
    await transfers.createTransfer(
      ownerCtx,
      { date, fromGodownId: main, toGodownId: back, narration: transferNote, lines: [{ itemId: widget, quantity: '30' }, { itemId: gadget, quantity: '10' }], post: true },
      { valuesVisible: true },
    );
    created += 1;
  }
  const postedNote = `${MARK} A2 Excess found while unpacking`;
  if (!(await exists(client, companyId, 'stock_adjustments', postedNote))) {
    await adjustments.createAdjustment(
      ownerCtx,
      { date, narration: postedNote, lines: [{ itemId: gizmo, godownId: main, direction: 'in', quantity: '5', unitCost: '30', reason: 'excess' }], post: true },
      { valuesVisible: true },
    );
    created += 1;
  }

  // Override stock_adjustment = practice, keeping whatever else the company has set.
  const ownerSettings = { client, companyId, actor: { userId: owner.userId } };
  const view = await settings.getSettings(ownerSettings);
  if (!view.review.overrides.some((o) => o.documentType === 'stock_adjustment')) {
    await settings.putReviewPolicy(ownerSettings, {
      expectedVersion: view.version,
      policy: view.review.policy,
      overrides: [...view.review.overrides, { documentType: 'stock_adjustment', policy: 'practice' }],
    });
  }

  const makerCtx = reviewCtx(client, companyId, store);
  const reviewerCtx = reviewCtx(client, companyId, manager);
  const specs: Array<{ key: string; flow: 'submitted' | 'returned' | 'approved'; item: string; qty: string; reason: 'damage' | 'shortage' | 'physical_count' }> = [
    { key: 'A3 Damaged in the back store', flow: 'submitted', item: gadget, qty: '2', reason: 'damage' },
    { key: 'A4 Count on shelf C', flow: 'submitted', item: gizmo, qty: '500', reason: 'physical_count' },
    { key: 'A5 Shelf B shortage', flow: 'returned', item: widget, qty: '4', reason: 'shortage' },
    { key: 'A6 Damaged carton', flow: 'approved', item: widget, qty: '1', reason: 'damage' },
  ];
  for (const spec of specs) {
    const note = `${MARK} ${spec.key}`;
    if (await exists(client, companyId, 'stock_adjustments', note)) continue;
    const draft = await adjustments.createAdjustment(
      storeCtx,
      { date, narration: note, lines: [{ itemId: spec.item, godownId: main, direction: 'out', quantity: spec.qty, reason: spec.reason }] },
      { valuesVisible: false },
    );
    created += 1;
    const submitted = await review.submit(makerCtx, {
      documentType: 'stock_adjustment',
      documentId: draft.adjustment.id,
      documentVersion: draft.adjustment.version,
    });
    if (spec.flow === 'submitted') continue;
    await review.open(reviewerCtx, submitted.item.id);
    if (spec.flow === 'returned') {
      await review.reject(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, comment: 'Count again - shelf B was not counted.' });
    } else {
      await review.approve(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    }
  }
  return created;
}

async function seedCompanyD(client: PoolClient, companyId: string, owner: Actor, accountant: Actor): Promise<number> {
  const date = await today(client);
  await ensureMultiGodown(client, companyId, owner);
  const showroom = await ensureGodown(client, companyId, owner, 'Showroom');
  const main = (await client.query<{ id: string }>('SELECT id FROM godowns WHERE company_id = $1 AND is_default', [companyId])).rows[0]!.id;
  const item = await ensureItem(client, companyId, owner, 'Demo Showroom Item', '25', '200');

  const note = `${MARK} D1 Stock to the showroom`;
  if (await exists(client, companyId, 'stock_transfers', note)) return 0;
  const draft = await transfers.createTransfer(
    inventoryCtx(client, companyId, accountant),
    { date, fromGodownId: main, toGodownId: showroom, narration: note, lines: [{ itemId: item, quantity: '10' }] },
    { valuesVisible: true },
  );
  await review.submit(reviewCtx(client, companyId, accountant), {
    documentType: 'stock_transfer',
    documentId: draft.transfer.id,
    documentVersion: draft.transfer.version,
  });
  return 1;
}
