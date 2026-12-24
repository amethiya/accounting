/**
 * T-1202 live check (tests paused): the valuation service against a seeded database.
 *
 *   DATABASE_URL=... DATABASE_MIGRATION_URL=... tsx scripts/dev/valuation-live-check.ts
 *
 * One transaction as the runtime role (RLS applies) against "Demo Company A"; ROLLED BACK at the end.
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

async function expectReason(client: pg.PoolClient, label: string, reason: string, params: Record<string, unknown> | null, fn: () => Promise<unknown>): Promise<void> {
  await client.query('SAVEPOINT s');
  try {
    await fn();
    report(label, false, 'no error thrown');
  } catch (err) {
    const got = err instanceof AppError ? { reason: err.reason, params: err.params } : String(err);
    const ok = err instanceof AppError && err.reason === reason && (params === null || JSON.stringify(err.params) === JSON.stringify(params));
    report(label, ok, got);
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
    const today = (await client.query<{ d: string }>(`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`)).rows[0]!.d;
    const settings = await accountingService.getSettings(ctx);
    const godown = (await client.query<{ id: string }>(`SELECT id FROM godowns WHERE company_id = $1 AND is_default`, [companyId])).rows[0]!.id;
    const g2 = (await client.query<{ id: string }>(`INSERT INTO godowns (company_id, name) VALUES ($1, 'Valuation G2') RETURNING id`, [companyId])).rows[0]!.id;

    // The current FY and a future one (rows are created lazily by dated writes).
    const curFy = (await accountingService.assertDocumentDate(ctx, today)).financialYear;
    const next = new Date(`${curFy.endDate}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const nextDate = next.toISOString().slice(0, 10);
    const futFy = (await accountingService.assertDocumentDate(ctx, nextDate)).financialYear;
    // The demo company's books are locked through 2025-04-30: the first dated write must come after that.
    const afterLock = new Date(`${settings.lockedThrough ?? settings.booksStartDate}T00:00:00Z`);
    afterLock.setUTCDate(afterLock.getUTCDate() + (settings.lockedThrough ? 1 : 0));
    const firstDate = afterLock.toISOString().slice(0, 10);
    const firstFy = (await accountingService.assertDocumentDate(ctx, firstDate)).financialYear;
    const years = await accountingService.listFinancialYears(ctx);
    report('listFinancialYears returns the rows', years.length >= 3 && years.every((y) => /^\d{4}-\d{2}-\d{2}$/.test(y.startDate)), years.map((y) => y.label));

    const methods0 = await inventoryService.listValuationMethods(ctx);
    report('default method is weighted_average for every year', methods0.every((m) => m.method === 'weighted_average' && !m.explicit), methods0.map((m) => [m.label, m.method]));

    // AC 7 period_locked (no movements exist yet): the first year starts inside the demo lock (through 2025-04-30).
    await expectReason(client, 'AC7 locked period -> INVENTORY_METHOD_LOCKED period_locked', 'INVENTORY_METHOD_LOCKED', { reason: 'period_locked' }, () =>
      inventoryService.setValuationMethod(ctx, firstFy.id, 'fifo'),
    );

    // Data: opening 10 @ 100; in 10 @ 130 (d1); out 5 (d2); transfer 4 to G2 (d2).
    const item = await mastersService.createItem(client, companyId, { name: 'Valuation Widget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '10', openingStockRate: '100' } as never, actor);
    const src = (type: 'stock_adjustment' | 'stock_transfer', id: string) => ({ module: 'inventory', type, id });
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const d1 = firstDate;
    const d2 = today;
    await inventoryService.recordMovements(ctx, src('stock_adjustment', id(1)), { date: d1, lines: [{ itemId: item.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '10', unitCost: '130' }] });
    await inventoryService.recordMovements(ctx, src('stock_adjustment', id(2)), { date: d2, lines: [{ itemId: item.id, godownId: godown, direction: 'out', kind: 'adjustment_out', quantity: '5' }] });
    await inventoryService.recordMovements(ctx, src('stock_transfer', id(3)), {
      date: d2,
      lines: [
        { itemId: item.id, godownId: godown, direction: 'out', kind: 'transfer_out', quantity: '4' },
        { itemId: item.id, godownId: g2, direction: 'in', kind: 'transfer_in', quantity: '4' },
      ],
    });

    const v1 = await inventoryService.valuationAsOf(ctx, { asOf: today, itemIds: [item.id] });
    const r1 = v1.rows[0]!;
    report('AC1 live: qty 15.0000, unitCost 115.0000, value 1725.00, total 1725.00', r1.quantity === '15.0000' && r1.unitCost === '115.0000' && r1.value === '1725.00' && v1.totalValue === '1725.00', v1);
    const vG1 = await inventoryService.valuationAsOf(ctx, { asOf: today, itemIds: [item.id], godownId: godown });
    const vG2 = await inventoryService.valuationAsOf(ctx, { asOf: today, itemIds: [item.id], godownId: g2 });
    report('AC5 live: transfer keeps company value; godown values = qty x 115.0000 (11 -> 1265.00, 4 -> 460.00)', vG1.rows[0]!.quantity === '11.0000' && vG1.rows[0]!.value === '1265.00' && vG2.rows[0]!.quantity === '4.0000' && vG2.rows[0]!.value === '460.00' && vG1.rows[0]!.unitCost === '115.0000', { vG1, vG2 });
    const vBefore = await inventoryService.valuationAsOf(ctx, { asOf: d1, itemIds: [item.id] });
    report('as-of an earlier date replays only to that date (20 @ 115 = 2300.00)', vBefore.rows[0]!.value === '2300.00' && vBefore.rows[0]!.quantity === '20.0000', vBefore);

    const led = await inventoryService.itemLedger(ctx, { itemId: item.id, from: settings.booksStartDate, to: today });
    console.warn(JSON.stringify(led, null, 1).slice(0, 2500));
    report('itemLedger from books start: opening zero, 5 rows (opening, in, out, transfer out, transfer in), closing 15 / 1725.00',
      led.opening.quantity === '0.0000' && led.rows.length === 5 && led.closing.quantity === '15.0000' && led.closing.value === '1725.00', { opening: led.opening, n: led.rows.length, closing: led.closing });
    const outRow = led.rows.find((r) => r.kind === 'adjustment_out');
    report('itemLedger out row valued 575.00 at 115.0000', outRow?.outValue === '575.00' && outRow.unitCost === '115.0000', outRow);
    const ledAfterOpening = await inventoryService.itemLedger(ctx, { itemId: item.id, from: d2, to: today });
    report('itemLedger from d2: opening snapshot 20 / 2300.00', ledAfterOpening.opening.quantity === '20.0000' && ledAfterOpening.opening.value === '2300.00', ledAfterOpening.opening);
    const ledG2 = await inventoryService.itemLedger(ctx, { itemId: item.id, from: d1, to: today, godownId: g2 });
    report('itemLedger godown filter: G2 has 1 row, running 4.0000 / 460.00', ledG2.rows.length === 1 && ledG2.closing.quantity === '4.0000' && ledG2.closing.value === '460.00', ledG2);

    // AC 1 back-dated: an in 5 @ 70 dated BEFORE the out (same date as in #1, later seq) recomputes the out.
    await inventoryService.recordMovements(ctx, src('stock_adjustment', id(4)), { date: d1, lines: [{ itemId: item.id, godownId: godown, direction: 'in', kind: 'adjustment_in', quantity: '5', unitCost: '70' }] });
    const led2 = await inventoryService.itemLedger(ctx, { itemId: item.id, from: d1, to: today });
    const out2 = led2.rows.find((r) => r.kind === 'adjustment_out');
    report('AC1 back-dated in 5 @ 70 before the out: out valued 530.00 at 106.0000 (nothing stored)', out2?.outValue === '530.00' && out2.unitCost === '106.0000', out2);

    // AC 7: has_movements on the current FY; success + audit on the future FY.
    await expectReason(client, 'AC7 FY with valued movements -> INVENTORY_METHOD_LOCKED has_movements', 'INVENTORY_METHOD_LOCKED', { reason: 'has_movements' }, () =>
      inventoryService.setValuationMethod(ctx, curFy.id, 'fifo'),
    );
    await expectReason(client, 'AC7 first FY (movements in later inheriting years) -> has_movements', 'INVENTORY_METHOD_LOCKED', { reason: 'has_movements' }, () =>
      inventoryService.setValuationMethod(ctx, firstFy.id, 'fifo'),
    );
    const set = await inventoryService.setValuationMethod(ctx, futFy.id, 'fifo');
    report('AC7 future FY -> fifo succeeds', set.method === 'fifo' && set.explicit, set);
    const audit = (await client.query(`SELECT action, entity_type, summary FROM audit_log WHERE action = 'inventory.valuation_method.set' AND entity_id = $1`, [futFy.id])).rows;
    report('AC7 audited inventory.valuation_method.set with before/after', audit.length === 1 && audit[0].summary.from === 'weighted_average' && audit[0].summary.to === 'fifo', audit);
    const noop = await inventoryService.setValuationMethod(ctx, futFy.id, 'fifo');
    const auditCount = (await client.query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'inventory.valuation_method.set' AND entity_id = $1`, [futFy.id])).rows[0].n as number;
    report('re-setting the same method is a no-op (no second audit row)', noop.method === 'fifo' && auditCount === 1, auditCount);

    // AC 6 live: out in the future (FIFO) year converts the prior closing (WA) state to one layer.
    await inventoryService.recordMovements(ctx, src('stock_adjustment', id(5)), { date: nextDate, lines: [{ itemId: item.id, godownId: godown, direction: 'out', kind: 'adjustment_out', quantity: '5' }] });
    const led3 = await inventoryService.itemLedger(ctx, { itemId: item.id, from: nextDate, to: nextDate });
    const priorFyValue = await inventoryService.valuationAsOf(ctx, { asOf: today, itemIds: [item.id] });
    report('AC6 live: first FIFO out consumes the converted layer: 5 @ 106.0000 = 530.00; prior FY value unchanged (2120.00)', led3.rows[0]?.outValue === '530.00' && priorFyValue.rows[0]!.value === '2120.00' && led3.opening.value === '2120.00', { row: led3.rows[0], opening: led3.opening, priorFyValue });
    await expectReason(client, 'service item -> itemLedger INVENTORY_ITEM_NOT_STOCKABLE', 'INVENTORY_ITEM_NOT_STOCKABLE', null, async () => {
      const svc = await mastersService.createItem(client, companyId, { name: 'Valuation Service', itemType: 'service', unit: 'HRS' } as never, actor);
      return inventoryService.itemLedger(ctx, { itemId: svc.id, from: d1, to: today });
    });
    await expectReason(client, 'unknown financial year -> REQUEST_VALIDATION_FAILED', 'REQUEST_VALIDATION_FAILED', null, () =>
      inventoryService.setValuationMethod(ctx, '99999999-9999-4999-8999-999999999999', 'fifo'),
    );

    // whole-company run with no itemIds works and totals as the sum of the 2dp rows
    const all = await inventoryService.valuationAsOf(ctx, { asOf: today });
    report('all-items valuation: totalValue is 2 dp', /^-?\d+\.\d{2}$/.test(all.totalValue) && all.rows.every((r) => /^-?\d+\.\d{4}$/.test(r.quantity) && /^-?\d+\.\d{4}$/.test(r.unitCost) && /^-?\d+\.\d{2}$/.test(r.value)), { rows: all.rows.length, total: all.totalValue });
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
