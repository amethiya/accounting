import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let categoryId: string;
let assetId: string;

const asset = (over: object = {}) => ({
  name: 'Delivery van',
  categoryId,
  purchaseDate: '2025-04-01',
  putToUseDate: '2025-04-01',
  cost: '100000',
  residualValue: '5000',
  method: 'slm',
  lifeYears: '5',
  ...over,
});

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['fixed_assets']);
}, 60_000);
afterAll(() => h.close());

describe('fixed assets', () => {
  it('refuses every call while the company has the feature off', async () => {
    const off = await h.company([]);
    const res = await off.get('/fixed-assets/assets');
    expect([res.status, res.body.error.reason]).toEqual([409, 'MODULE_FEATURE_DISABLED']);
  });

  it('creates a category from a template and its ledger under Fixed Assets', async () => {
    const { data } = await c.ok(c.get('/fixed-assets/category-templates'));
    const car = data.find((t: { key: string }) => t.key === 'motor_car');
    expect(car).toMatchObject({ lifeYears: '8', taxRate: '15' });
    const category = await c.ok(c.post('/fixed-assets/categories', { name: 'Vehicles', method: 'slm', lifeYears: car.lifeYears, residualPercent: car.residualPercent, wdvRate: null, taxRate: car.taxRate, assetLedgerId: null }));
    categoryId = category.id;
    expect(category.assetLedger.name).toBe('Vehicles');
    const again = await c.post('/fixed-assets/categories', { name: 'vehicles', method: 'slm', lifeYears: '8', residualPercent: '5', wdvRate: null, taxRate: null, assetLedgerId: null });
    expect(again.status).toBe(409);
  });

  it('validates the figures of an asset', async () => {
    const bad = await c.post('/fixed-assets/assets', asset({ residualValue: '100001', putToUseDate: '2025-03-01' }));
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fieldIssues).sort()).toEqual(['openingAccumulated', 'putToUseDate', 'residualValue']);
  });

  it('charges depreciation in one balanced entry, once', async () => {
    assetId = (await c.ok(c.post('/fixed-assets/assets', asset()))).id;
    const preview = await c.ok(c.get('/fixed-assets/depreciation/preview?to=2026-03-31'));
    expect(preview.total).toBe('18989.59');
    const run = await c.ok(c.post('/fixed-assets/depreciation/runs', { to: '2026-03-31' }));
    expect(run).toMatchObject({ total: '18989.59', assetCount: 1, canUndo: true });
    expect(await c.balance('Depreciation')).toBe('18989.59');
    expect(await c.balance('Accumulated Depreciation')).toBe('-18989.59');
    const twice = await c.post('/fixed-assets/depreciation/runs', { to: '2026-03-31' });
    expect(twice.body.error.reason).toBe('ASSET_NOTHING_DUE');
  });

  it('locks the figures after depreciation but still lets the name change', async () => {
    const d = await c.ok(c.get(`/fixed-assets/assets/${assetId}`));
    expect(d.locked).toBe(true);
    const cost = await c.put(`/fixed-assets/assets/${assetId}`, asset({ cost: '90000', version: d.version }));
    expect(cost.body.error.reason).toBe('ASSET_FIGURES_LOCKED');
    const renamed = await c.ok(c.put(`/fixed-assets/assets/${assetId}`, asset({ name: 'Van MH-12', version: d.version })));
    expect(renamed.name).toBe('Van MH-12');
    const stale = await c.put(`/fixed-assets/assets/${assetId}`, asset({ version: d.version }));
    expect(stale.body.error.reason).toBe('MODULE_VERSION_CONFLICT');
  });

  it('keeps the entry out of reach of the accounting screens', async () => {
    const { data } = await c.ok(c.get('/fixed-assets/depreciation/runs'));
    const res = await c.post(`/accounting/vouchers/${data[0].voucherId}/void`, { reason: 'x', expectedVersion: 1 });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await c.balance('Depreciation')).toBe('18989.59');
  });

  it('sells an asset: catch-up depreciation, cost out, gain or loss, and back again', async () => {
    let d = await c.ok(c.get(`/fixed-assets/assets/${assetId}`));
    const bank = await c.ledgerId('Cash');
    const early = await c.post(`/fixed-assets/assets/${assetId}/dispose`, { date: '2026-03-31', saleAmount: '70000', proceedsLedgerId: bank, version: d.version });
    expect(early.body.error.reason).toBe('ASSET_DISPOSAL_DATE_INVALID');
    const future = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const ahead = await c.post(`/fixed-assets/assets/${assetId}/dispose`, { date: future, saleAmount: '70000', proceedsLedgerId: bank, version: d.version });
    expect(ahead.body.error.reason).toBe('ASSET_DISPOSAL_IN_FUTURE');
    d = await c.ok(c.post(`/fixed-assets/assets/${assetId}/dispose`, { date: '2026-06-30', saleAmount: '70000', proceedsLedgerId: bank, version: d.version }));
    // 91 more days: 95,000 x 91 / 1,826 = 4,734.39
    expect(d.accumulated).toBe('23723.98');
    expect(d.disposal).toMatchObject({ saleAmount: '70000.00', gainOrLoss: '-6276.02' });
    expect(await c.balance('Loss on Sale of Assets')).toBe('6276.02');
    expect(await c.balance('Accumulated Depreciation')).toBe('0.00');
    expect(await c.balance('Vehicles')).toBe('-100000.00');
    expect(await c.balance('Depreciation')).toBe('23723.98');
    const [run] = (await c.ok(c.get('/fixed-assets/depreciation/runs'))).data;
    expect(run.canUndo).toBe(false);

    d = await c.ok(c.post(`/fixed-assets/assets/${assetId}/undo-disposal`, { reason: 'Buyer returned it', version: d.version }));
    expect([d.status, d.accumulated]).toEqual(['active', '18989.59']);
    const undone = await c.ok(c.post(`/fixed-assets/depreciation/runs/${run.id}/undo`, { reason: 'Wrong life', version: run.version }));
    expect(undone.status).toBe('voided');
    expect(await c.balance('Depreciation')).toBe('0.00');
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('works out the income-tax blocks and carries them to the next year', async () => {
    await c.ok(c.put('/fixed-assets/tax-blocks/opening', { fyStart: '2025-04-01', rate: '15', opening: '200000' }));
    const y1 = await c.ok(c.get('/fixed-assets/tax-blocks?fyStart=2025-04-01'));
    expect(y1.rows[0]).toMatchObject({ opening: '200000.00', additionsFull: '100000.00', depreciation: '45000.00', closing: '255000.00', openingSource: 'entered' });
    const y2 = await c.ok(c.get('/fixed-assets/tax-blocks?fyStart=2026-04-01'));
    expect(y2.rows[0]).toMatchObject({ opening: '255000.00', openingSource: 'carried', depreciation: '38250.00' });
  });

  it('is closed to a role without the permission and to another company', async () => {
    const sales = await h.as('sales-user');
    const refused = await sales.get('/fixed-assets/assets');
    expect([refused.status, refused.body.error.reason]).toEqual([403, 'RBAC_PERMISSION_MISSING']);
    const other = await h.company(['fixed_assets']);
    expect((await other.get(`/fixed-assets/assets/${assetId}`)).status).toBe(404);
  });
});
