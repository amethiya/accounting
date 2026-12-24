/**
 * T-1201 AC 5 and 6: a scratch check of the stock-write path (not shipped, not a route, not a test).
 *
 *   DATABASE_URL=... tsx scripts/dev/inventory-ledger-check.ts
 *
 * Runs everything in ONE transaction as the runtime role (RLS applies) against "Demo Company A"
 * and ROLLS BACK at the end, so the database is left as found. Each scenario sits in a savepoint.
 */
import pg from 'pg';

import { AppError } from '../../src/common/errors.js';
import { env } from '../../src/config/env.js';
import * as accountingService from '../../src/modules/accounting/accounting.service.js';
import * as inventoryService from '../../src/modules/inventory/inventory.service.js';
import * as mastersService from '../../src/modules/masters/masters.service.js';
import { setSessionVars } from '../../src/modules/tenancy/tenancy.session.js';

const owner = new pg.Pool({ connectionString: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL, max: 1 });
const app = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });

let failures = 0;
function report(label: string, ok: boolean, detail: unknown): void {
  if (!ok) failures += 1;
  console.warn(`${ok ? 'PASS' : 'FAIL'}  ${label}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

async function expectReason(client: pg.PoolClient, label: string, reason: string, fn: () => Promise<unknown>): Promise<void> {
  await client.query('SAVEPOINT s');
  try {
    await fn();
    report(label, false, 'no error thrown');
  } catch (err) {
    const got = err instanceof AppError ? err.reason : String(err);
    report(label, got === reason, got);
  }
  await client.query('ROLLBACK TO SAVEPOINT s');
}

async function main(): Promise<void> {
  const o = await owner.connect();
  const companyId = (await o.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`)).rows[0]?.id;
  const userId = (await o.query<{ id: string }>(`SELECT id FROM users WHERE email = 'demo-accountant-manager@demo.booksERP.test'`)).rows[0]?.id;
  o.release();
  if (!companyId || !userId) throw new Error('Run the demo seed first.');

  const client = await app.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const ctx = { client, companyId, actor: { userId } };
    const actor = { userId };

    const goods = await mastersService.createItem(client, companyId, { name: 'Check Widget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '10', openingStockRate: '100' } as never, actor);
    const service = await mastersService.createItem(client, companyId, { name: 'Check Service', itemType: 'service', unit: 'HRS' } as never, actor);
    const godown = (await client.query<{ id: string }>(`SELECT id FROM godowns WHERE company_id = $1 AND is_default`, [companyId])).rows[0]?.id;
    if (!godown) throw new Error('No default godown.');
    const today = (await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]!.d;
    const src = (id: string) => ({ module: 'inventory', type: 'stock_adjustment', id });
    const docA = '11111111-1111-4111-8111-111111111111';
    const docB = '22222222-2222-4222-8222-222222222222';

    // AC 6 (before any movement): the item master's opening stock sits in the default godown.
    const before = await inventoryService.quantityOnHand(ctx, { itemIds: [goods.id], asOf: today });
    report('quantityOnHand includes item-master opening stock', before[0]?.quantity === '10.0000', before);

    // AC 5: rows land.
    const inRes = await inventoryService.recordMovements(ctx, src(docA), {
      date: today,
      lines: [{ itemId: goods.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '5', unitCost: '120' }],
    });
    const rows = (await client.query(`SELECT quantity::text, unit_cost::text, direction, kind FROM stock_movements WHERE source_id = $1`, [docA])).rows;
    report('recordMovements inserts rows', inRes.movementIds.length === 1 && rows.length === 1, { inRes, rows });

    // the service item and the other failure modes
    await expectReason(client, 'service item -> INVENTORY_ITEM_NOT_STOCKABLE', 'INVENTORY_ITEM_NOT_STOCKABLE', () =>
      inventoryService.recordMovements(ctx, src(docB), { date: today, lines: [{ itemId: service.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '1' }] }),
    );
    await expectReason(client, 'before books start -> ACCOUNTING_BEFORE_BOOKS_START', 'ACCOUNTING_BEFORE_BOOKS_START', () =>
      inventoryService.recordMovements(ctx, src(docB), { date: '2000-01-01', lines: [{ itemId: goods.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '1' }] }),
    );

    await client.query('SAVEPOINT lock');
    const settings = await accountingService.getSettings(ctx);
    await accountingService.setPeriodLock(ctx, { lockedThrough: settings.booksStartDate, expectedLockedThrough: settings.lockedThrough });
    await expectReason(client, 'locked period -> ACCOUNTING_PERIOD_LOCKED', 'ACCOUNTING_PERIOD_LOCKED', () =>
      inventoryService.recordMovements(ctx, src(docB), { date: settings.booksStartDate, lines: [{ itemId: goods.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '1' }] }),
    );
    await client.query('ROLLBACK TO SAVEPOINT lock');

    await client.query('SAVEPOINT off');
    await client.query(
      `INSERT INTO company_feature_toggles (company_id, feature_key, enabled, updated_by) VALUES ($1, 'inventory', false, $2)
       ON CONFLICT (company_id, feature_key) DO UPDATE SET enabled = false`,
      [companyId, userId],
    );
    await expectReason(client, 'inventory off -> INVENTORY_DISABLED', 'INVENTORY_DISABLED', () =>
      inventoryService.recordMovements(ctx, src(docB), { date: today, lines: [{ itemId: goods.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '1' }] }),
    );
    await client.query('ROLLBACK TO SAVEPOINT off');

    // Outflow larger than stock inserts and warns (10 opening + 5 in = 15 on hand).
    const outRes = await inventoryService.recordMovements(ctx, src(docB), {
      date: today,
      lines: [{ itemId: goods.id, godownId: godown, direction: 'out', kind: 'adjustment_out', quantity: '20' }],
    });
    report('outflow beyond stock inserts and warns STOCK_GOES_NEGATIVE', outRes.movementIds.length === 1 && outRes.warnings[0]?.code === 'STOCK_GOES_NEGATIVE', outRes.warnings);

    // preview: same warning, nothing written
    const countBefore = (await client.query(`SELECT count(*)::int AS n FROM stock_movements`)).rows[0].n as number;
    const prev = await inventoryService.previewMovements(ctx, src(docB), {
      date: today,
      lines: [{ itemId: goods.id, godownId: godown, direction: 'out', kind: 'adjustment_out', quantity: '1' }],
    });
    const countAfter = (await client.query(`SELECT count(*)::int AS n FROM stock_movements`)).rows[0].n as number;
    report('previewMovements warns with lowest running quantity (-6.0000) and writes nothing', prev.warnings.length === 1 && (prev.warnings[0]?.params as { quantity?: string } | undefined)?.quantity === '-6.0000' && countBefore === countAfter, { prev, countBefore, countAfter });

    // AC 6: excludes voided rows. 10 + 5 - 20 = -5; voiding the out restores 15.
    const qtyNeg = await inventoryService.quantityOnHand(ctx, { itemIds: [goods.id], asOf: today });
    const voided = await inventoryService.voidMovements(ctx, src(docB), 'check');
    const qtyAfterVoid = await inventoryService.quantityOnHand(ctx, { itemIds: [goods.id], asOf: today });
    report('quantityOnHand = 10 + 5 - 20', qtyNeg[0]?.quantity === '-5.0000', qtyNeg);
    report('voided movements are excluded', voided.voidedCount === 1 && qtyAfterVoid[0]?.quantity === '15.0000', { voided, qtyAfterVoid });

    // godown filter: opening belongs to the default godown only
    const other = (await client.query<{ id: string }>(
      `INSERT INTO godowns (company_id, name) VALUES ($1, 'Check Godown 2') RETURNING id`, [companyId])).rows[0]!.id;
    const inOther = await inventoryService.quantityOnHand(ctx, { itemIds: [goods.id], asOf: today, godownId: other });
    report('opening stock is not in a non-default godown', inOther[0]?.quantity === '0.0000', inOther);

    // AC 7 at the service layer: the item-change guard (the HTTP check is done with curl)
    await import('../../src/modules/inventory/inventory.guards.js');
    await expectReason(client, 'item with movements -> service: INVENTORY_ITEM_HAS_MOVEMENTS', 'INVENTORY_ITEM_HAS_MOVEMENTS', () =>
      mastersService.updateItem(client, companyId, goods.id, { itemType: 'service', hsnCode: null } as never, actor),
    );
    await expectReason(client, 'item with stock -> inactive: INVENTORY_ITEM_HAS_STOCK', 'INVENTORY_ITEM_HAS_STOCK', () =>
      mastersService.setItemStatus(client, companyId, goods.id, 'inactive', actor),
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await app.end();
    await owner.end();
  }
  console.warn(failures === 0 ? 'ALL PASS (transaction rolled back)' : `${failures} FAILED`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
