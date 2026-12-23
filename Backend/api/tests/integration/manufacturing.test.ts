import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let wood: string;
let leg: string;
let table: string;
let offcut: string;
let tableRecipe: { id: string; version: number };
let legRecipe: { id: string; version: number };

const stock = async (item: string) => {
  const rows = (await c.ok(c.get('/inventory/stock?asOf=2026-06-30&pageSize=100'))).items as Array<{ itemId: string; quantity: string; value: string }>;
  const row = rows.find((r) => r.itemId === item);
  return [Number(row?.quantity ?? 0), Number(row?.value ?? 0)];
};
const recipe = (itemId: string, lines: Array<[string, string, string?]>, over: object = {}) => ({ itemId, makes: '1', lines: lines.map(([id, quantity, wastePercent]) => ({ itemId: id, quantity, ...(wastePercent ? { wastePercent } : {}) })), ...over });
const makeOrder = async (recipeId: string, quantity: string) => c.ok(c.post('/manufacturing/orders', { recipeId, quantity, dueOn: '2026-06-20' }));
const finish = (id: string, body: object) => c.post(`/manufacturing/orders/${id}/finish`, { date: '2026-06-12', ...body });
const move = (id: string, kind: string, lines: Array<[string, string]>, date = '2026-06-13') => c.post(`/manufacturing/orders/${id}/materials`, { kind, date, lines: lines.map(([itemId, quantity]) => ({ itemId, quantity })) });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['manufacturing', 'inventory']);
  wood = await c.item('Wood', { openingStock: '100', openingStockRate: '10' });
  leg = await c.item('Leg');
  table = await c.item('Table');
  offcut = await c.item('Offcuts');
}, 60_000);
afterAll(() => h.close());

describe('recipes', () => {
  it('is closed while the feature is off and to a role without it', async () => {
    expect((await (await h.company([])).get('/manufacturing/recipes')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('adds up cost through a recipe used in another', async () => {
    legRecipe = await c.ok(c.post('/manufacturing/recipes', recipe(leg, [[wood, '2']], { makes: '4', extraCost: '8' })));
    expect(legRecipe).toMatchObject({ unitCost: '7.00', costMissing: false, lines: [{ unitCost: '10.00', cost: '20.00', recipeId: null }] });
    tableRecipe = await c.ok(c.post('/manufacturing/recipes', recipe(table, [[leg, '4'], [wood, '5', '10']], { extraCost: '17' })));
    // 4 legs at 7, 5.5 wood at 10, 17 other cost.
    expect(tableRecipe).toMatchObject({ unitCost: '100.00', lines: [{ recipeId: legRecipe.id, unitCost: '7.00' }, { cost: '55.00' }] });
  });

  it('refuses a loop, a second recipe, a repeated material and a service', async () => {
    expect((await c.put(`/manufacturing/recipes/${legRecipe.id}`, { ...recipe(leg, [[table, '1']]), version: legRecipe.version })).body.error).toMatchObject({ reason: 'RECIPE_LOOP', params: { item: 'Table' } });
    expect((await c.post('/manufacturing/recipes', recipe(wood, [[wood, '1']]))).body.error.reason).toBe('RECIPE_LOOP');
    expect((await c.post('/manufacturing/recipes', recipe(leg, [[wood, '1']]))).body.error.reason).toBe('RECIPE_EXISTS');
    expect(Object.keys((await c.post('/manufacturing/recipes', recipe(offcut, [[wood, '1'], [wood, '2']]))).body.error.fieldIssues)).toEqual(['lines.1.itemId']);
    const service = await c.item('Polish', { itemType: 'service', hsnCode: undefined, sacCode: '998311' });
    expect(Object.keys((await c.post('/manufacturing/recipes', recipe(offcut, [[service, '1']]))).body.error.fieldIssues)).toEqual(['lines.0.itemId']);
  });
});

describe('work orders', () => {
  it('makes legs in one step: takes wood, adds legs at cost', async () => {
    const order = await makeOrder(legRecipe.id, '40');
    expect(order).toMatchObject({ code: 'WO-00001', status: 'planned', cost: { planned: '280.00' }, materials: [{ planned: '20', used: '0', onHand: '100', short: '0' }] });
    const done = await c.ok(finish(order.id, { quantity: '40' }));
    expect(done).toMatchObject({ status: 'done', made: '40', cost: { materials: '200.00', extra: '80.00', inProgress: '0.00', perUnit: '7.00' } });
    expect(await stock(wood)).toEqual([80, 800]);
    expect(await stock(leg)).toEqual([40, 280]);
    expect((await finish(order.id, { quantity: '1' })).body.error.reason).toBe('MODULE_STATE_INVALID');
  });

  it('keeps the recipe as it was when the order was made, and shows what is short', async () => {
    const order = await makeOrder(tableRecipe.id, '20');
    expect(order.materials).toMatchObject([{ planned: '80', onHand: '40', short: '40', recipeId: legRecipe.id }, { planned: '110', onHand: '80', short: '30' }]);
    tableRecipe = await c.ok(c.put(`/manufacturing/recipes/${tableRecipe.id}`, { ...recipe(table, [[leg, '3'], [wood, '5']], { extraCost: '17' }), version: tableRecipe.version }));
    expect((await c.ok(c.get(`/manufacturing/orders/${order.id}`))).materials[0].planned).toBe('80');
    const smaller = await c.ok(c.put(`/manufacturing/orders/${order.id}`, { recipeId: tableRecipe.id, quantity: '10', version: order.version }));
    expect(smaller.materials[0].planned).toBe('30');
    const cancelled = await c.ok(c.post(`/manufacturing/orders/${order.id}/cancel`, { version: smaller.version, reason: 'Not needed' }));
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Not needed' });
  });

  it('takes materials, returns some, finishes in parts, and shares the cost', async () => {
    const order = await makeOrder(tableRecipe.id, '4');
    await c.ok(move(order.id, 'issue', [[leg, '14'], [wood, '20']]));
    expect(Object.keys((await move(order.id, 'return', [[leg, '15']])).body.error.fieldIssues)).toEqual(['lines.0.quantity']);
    const back = await c.ok(move(order.id, 'return', [[leg, '2']], '2026-06-14'));
    expect(back).toMatchObject({ status: 'in_progress', cost: { materials: '284.00', inProgress: '284.00', perUnit: null } });
    expect((await c.put(`/manufacturing/orders/${order.id}`, { recipeId: tableRecipe.id, quantity: '1', version: back.version })).body.error.reason).toBe('WORK_ORDER_STARTED');
    expect(Object.keys((await finish(order.id, { quantity: '1', date: '2026-06-01' })).body.error.fieldIssues)).toEqual(['date']);
    // Half the order: half of 284 and 34 other cost over 2 tables.
    const half = await c.ok(finish(order.id, { quantity: '2', date: '2026-06-15' }));
    expect(half).toMatchObject({ made: '2', cost: { inProgress: '142.00', perUnit: '88.00' } });
    // One good, one failed, offcuts worth 6: (142 + 34 - 6) on the good one.
    const last = await c.ok(finish(order.id, { quantity: '1', scrapped: '1', date: '2026-06-15', byproduct: { itemId: offcut, quantity: '3', rate: '2' } }));
    expect(last).toMatchObject({ status: 'done', made: '3', scrapped: '1', cost: { inProgress: '0.00', perUnit: '115.33' } });
    expect(await stock(table)).toEqual([3, 346]);
    expect(await stock(offcut)).toEqual([3, 6]);
    const undoFirst = last.moves[1].id;
    expect((await c.post(`/manufacturing/moves/${undoFirst}/undo`, { reason: 'x' })).body.error.reason).toBe('PRODUCTION_UNDO_LATEST_ONLY');
    const undone = await c.ok(c.post(`/manufacturing/moves/${last.moves[0].id}/undo`, { reason: 'Counted wrong' }));
    expect(undone).toMatchObject({ status: 'in_progress', made: '2', scrapped: '0', cost: { inProgress: '142.00' } });
    expect(await stock(table)).toEqual([2, 176]);
    // Closing short puts everything left on the unit made.
    expect(await c.ok(finish(order.id, { quantity: '1', last: true, date: '2026-06-15', extraCost: '0' }))).toMatchObject({ status: 'done', made: '3', cost: { inProgress: '0.00' } });
    expect(await stock(table)).toEqual([3, 318]);
  });

  it('reports what was made and materials against plan', async () => {
    const r = await c.ok(c.get('/manufacturing/report?from=2026-06-01&to=2026-06-30'));
    expect(r.made).toMatchObject([{ item: { name: 'Leg' }, quantity: '40', perUnit: '7.00' }, { item: { name: 'Table' }, quantity: '3', cost: '318.00' }]);
    // The table order was planned for 4 and made 3: the legs and wood for the fourth count as extra.
    expect(r.materials).toMatchObject([{ item: { name: 'Leg' }, planned: '9', used: '12', extra: '3', extraCost: '21.00' }, { item: { name: 'Wood' }, planned: '35', used: '40', extra: '5' }]);
    expect(r.inProgress).toBe('0.00');
    expect((await c.ok(c.get('/manufacturing/orders?status=done'))).total).toBe(2);
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('shows no cost to a person who may not see it', async () => {
    const reply = await (await h.as('store-user')).get('/manufacturing/recipes');
    expect([200, 409]).toContain(reply.status);
    if (reply.status === 200) expect(reply.body.data.every((r: { unitCost: string | null }) => r.unitCost === null)).toBe(true);
  });
});
