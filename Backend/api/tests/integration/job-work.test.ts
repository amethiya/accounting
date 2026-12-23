import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';

/** Job work both ways: our material at a workshop, and a customer's material with us. */
let h: Harness;
let c: TestCompany;
let cloth: string;
let thread: string;
let shirt: string;
let worker: string;
let customer: string;

const refusal = async (reply: Promise<Reply>) => (await reply).body.error;
const stock = async (item: string) => {
  const rows = (await c.ok(c.get('/inventory/stock?asOf=2026-06-30&pageSize=100'))).items as Array<{ itemId: string; quantity: string; value: string }>;
  const row = rows.find((r) => r.itemId === item);
  return [Number(row?.quantity ?? 0), Number(row?.value ?? 0)];
};
const body = (over: object = {}) => ({ side: 'sent', partyId: worker, itemId: shirt, quantity: '10', rate: '20', dueOn: '2026-06-20', materials: [{ itemId: cloth, quantity: '20' }, { itemId: thread, quantity: '5' }], ...over });
const order = (over: object = {}) => c.ok(c.post('/job-work/orders', body(over)));
const goods = (id: string, kind: string, lines: Array<[string, string, object?]>, date = '2026-06-10', over: object = {}) =>
  c.post(`/job-work/orders/${id}/goods`, { kind, date, lines: lines.map(([itemId, quantity, more]) => ({ itemId, quantity, ...more })), ...over });
const finish = (id: string, over: object) => c.post(`/job-work/orders/${id}/finish`, { date: '2026-06-12', ...over });
const undo = (id: string) => c.post(`/job-work/moves/${id}/undo`, { reason: 'Entered wrongly' });
const material = (o: { materials: Array<{ item: { id: string } }> }, id: string) => o.materials.find((m) => m.item.id === id);

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['inventory', 'multi_godown', 'job_work', 'stock_batches']);
  cloth = await c.item('Cloth', { openingStock: '100', openingStockRate: '10' });
  thread = await c.item('Thread', { openingStock: '50', openingStockRate: '2' });
  shirt = await c.item('Shirt');
  worker = (await c.ok(c.post('/masters/parties', { name: 'Stitch House', partyType: 'supplier', stateCode: '27', city: 'Pune' }))).id;
  customer = (await c.ok(c.post('/masters/parties', { name: 'Brand Co', partyType: 'customer', stateCode: '27' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('our material at a job worker', () => {
  let id: string;

  it('is closed while the feature is off', async () => {
    expect((await refusal((await h.company([])).get('/job-work/orders'))).reason).toBe('MODULE_FEATURE_DISABLED');
  });

  it('checks the party, the items and the quantities', async () => {
    const fields = async (over: object) => Object.keys((await refusal(c.post('/job-work/orders', body(over)))).fieldIssues);
    expect(await fields({ partyId: customer })).toEqual(['partyId']);
    expect(await fields({ materials: [{ itemId: cloth, quantity: '1' }, { itemId: cloth, quantity: '2' }] })).toEqual(['materials.1.itemId']);
    expect(await fields({ materials: [] })).toEqual(['materials']);
    expect(await fields({ quantity: '0' })).toEqual(['quantity']);
    const service = await c.item('Ironing', { itemType: 'service', hsnCode: undefined, sacCode: '998821' });
    expect(await fields({ itemId: service })).toEqual(['itemId']);
  });

  it('stays our stock at its value while it is away, and is not in any store a person can choose', async () => {
    const o = await order();
    id = o.id;
    expect(o).toMatchObject({ code: 'JW-00001', status: 'planned', party: { name: 'Stitch House' }, awayGodownId: null, materials: [{ planned: '20', given: '0', out: '0', onHand: '100' }, { planned: '5' }] });
    const sent = await c.ok(goods(id, 'material', [[cloth, '20'], [thread, '5']]));
    expect(sent).toMatchObject({ status: 'in_progress', materials: [{ given: '20', out: '20', onHand: '80' }, { out: '5', onHand: '45' }], moves: [{ kind: 'material', challanNumber: 'JC-00001', latest: true, lines: [{ quantity: '20', unitCost: '10.00' }, {}] }] });
    expect(await stock(cloth)).toEqual([100, 1000]);
    const stores = (await c.ok(c.get('/inventory/godowns?status=all'))).data as Array<{ id: string }>;
    expect(stores).toHaveLength(1);
    expect(stores.map((s) => s.id)).not.toContain(sent.awayGodownId);
    expect((await refusal(c.put(`/job-work/orders/${id}`, { ...body(), version: sent.version }))).reason).toBe('WORK_ORDER_STARTED');
  });

  it('shows what is still out, with its value and the last day to be back', async () => {
    expect(await c.ok(c.get('/job-work/out?side=sent'))).toMatchObject({
      rows: [{ order: { code: 'JW-00001' }, party: { name: 'Stitch House' }, item: { name: 'Cloth' }, quantity: '20', since: '2026-06-10', returnBy: '2027-06-09', value: '200.00' }, { item: { name: 'Thread' }, quantity: '5', value: '10.00' }],
      totalValue: '210.00',
    });
  });

  it('brings finished goods in at material cost, waste and work charge', async () => {
    expect(await refusal(finish(id, { quantity: '4', used: [{ itemId: cloth, quantity: '20', lost: '1' }] }))).toMatchObject({ reason: 'JOB_MORE_THAN_OUT', params: { item: 'Cloth', available: '20' } });
    expect((await finish(id, { quantity: '0' })).status).toBe(400);
    const done = await c.ok(finish(id, { quantity: '4', reference: 'SH/77', used: [{ itemId: cloth, quantity: '8', lost: '1' }, { itemId: thread, quantity: '2' }] }));
    // Cloth 9 x 10, thread 2 x 2, work 4 x 20 = 174 for 4 shirts.
    expect(done).toMatchObject({ finished: '4', status: 'in_progress', cost: { materials: '94.00', charge: '80.00', perUnit: '43.50' }, moves: [{ kind: 'finish', reference: 'SH/77', challanNumber: null, charge: '80.00' }, { latest: false }] });
    expect(material(done, cloth)).toMatchObject({ used: '8', lost: '1', out: '11' });
    expect(await stock(shirt)).toEqual([4, 174]);
    expect(await stock(cloth)).toEqual([91, 910]);
  });

  it('is not closed while goods are out, and is once the rest came back', async () => {
    const now = await c.ok(c.get(`/job-work/orders/${id}`));
    expect((await refusal(c.post(`/job-work/orders/${id}/close`, { version: now.version }))).reason).toBe('JOB_GOODS_STILL_OUT');
    expect((await refusal(goods(id, 'return', [[cloth, '12']], '2026-06-13'))).reason).toBe('JOB_MORE_THAN_OUT');
    expect((await goods(id, 'return', [[cloth, '1']], '2026-06-01')).status).toBe(400);
    const back = await c.ok(goods(id, 'return', [[cloth, '11'], [thread, '3']], '2026-06-13'));
    expect(back).toMatchObject({ status: 'in_progress', materials: [{ returned: '11', out: '0', onHand: '91' }, { out: '0' }] });
    expect((await c.ok(c.get('/job-work/out'))).rows).toEqual([]);
    expect(await c.ok(c.post(`/job-work/orders/${id}/close`, { version: back.version }))).toMatchObject({ status: 'done', finished: '4' });
    expect((await refusal(goods(id, 'material', [[cloth, '1']], '2026-06-14'))).reason).toBe('MODULE_STATE_INVALID');
  });

  it('undoes the newest step first, stock included', async () => {
    const now = await c.ok(c.get(`/job-work/orders/${id}`));
    expect((await refusal(undo(now.moves[1].id))).reason).toBe('PRODUCTION_UNDO_LATEST_ONLY');
    expect(await c.ok(undo(now.moves[0].id))).toMatchObject({ status: 'in_progress', materials: [{ out: '11' }, {}] });
    expect(await c.ok(undo(now.moves[1].id))).toMatchObject({ finished: '0', materials: [{ out: '20' }, {}] });
    expect(await stock(shirt)).toEqual([0, 0]);
    expect(await c.ok(undo(now.moves[2].id))).toMatchObject({ status: 'planned', materials: [{ given: '0', onHand: '100' }, {}] });
    const again = await c.ok(c.get(`/job-work/orders/${id}`));
    expect(await c.ok(c.post(`/job-work/orders/${id}/cancel`, { version: again.version, reason: 'Not needed' }))).toMatchObject({ status: 'cancelled' });
  });

  it('counts the oldest goods as the first to come back, and is done by itself when everything is settled', async () => {
    const o = await order({ quantity: '2', materials: [{ itemId: cloth, quantity: '10' }] });
    await c.ok(goods(o.id, 'material', [[cloth, '6']], '2026-05-01'));
    await c.ok(goods(o.id, 'material', [[cloth, '4']], '2026-05-20'));
    const since = async () => (await c.ok(c.get('/job-work/out'))).rows.map((r: { since: string; quantity: string }) => [r.since, r.quantity]);
    expect(await since()).toEqual([['2026-05-01', '10']]);
    await c.ok(finish(o.id, { quantity: '1', used: [{ itemId: cloth, quantity: '6' }] }));
    expect(await since()).toEqual([['2026-05-20', '4']]);
    expect(await c.ok(finish(o.id, { quantity: '1', charge: '0', used: [{ itemId: cloth, quantity: '4' }] }))).toMatchObject({ status: 'done' });
  });

  it('gives a challan with party, tax code and value, and a register of the period', async () => {
    const [first] = (await c.ok(c.get('/job-work/orders?status=done&side=sent'))).data;
    const { moves } = await c.ok(c.get(`/job-work/orders/${first.id}`));
    expect(await c.ok(c.get(`/job-work/moves/${moves.at(-1).id}/challan`))).toMatchObject({ kind: 'material', from: { gstin: '27AAPFU0939F1ZV' }, to: { name: 'Stitch House', address: 'Pune' }, lines: [{ name: 'Cloth', hsnCode: '940330', quantity: '6', value: '60.00' }], total: '60.00' });
    expect((await c.get(`/job-work/moves/${moves[0].id}/challan`)).status).toBe(404);
    const rows = (await c.ok(c.get('/job-work/register?side=sent&from=2026-05-01&to=2026-05-31'))).rows;
    expect(rows).toMatchObject([{ date: '2026-05-01', kind: 'material', quantity: '6' }, { date: '2026-05-20', quantity: '4' }]);
    expect((await c.get('/job-work/register?side=sent&from=2026-06-01&to=2026-05-31')).status).toBe(400);
  });

  it('follows batches to the job worker and back, and names the batch of what was made', async () => {
    const dye = await c.item('Dye', { tracking: 'batch' });
    const kurta = await c.item('Kurta', { tracking: 'batch' });
    const store = (await c.ok(c.get('/inventory/godowns'))).data[0].id;
    const adjustment = (await c.ok(c.post('/inventory/adjustments', { date: '2026-06-01', post: true, lines: [{ itemId: dye, godownId: store, direction: 'in', quantity: '9', unitCost: '5', reason: 'excess', lots: [{ code: 'D1', quantity: '4' }, { code: 'D2', quantity: '5' }] }] }))).adjustment;
    expect(adjustment.status).toBe('posted');
    const o = await order({ itemId: kurta, quantity: '3', materials: [{ itemId: dye, quantity: '6' }] });
    const sent = await c.ok(goods(o.id, 'material', [[dye, '6', { lots: [{ code: 'D2', quantity: '5' }] }]]));
    expect(sent.moves[0].lines[0].lots).toMatchObject([{ code: 'D2', quantity: '5.0000' }, { code: 'D1', quantity: '1.0000' }]);
    const away = await c.ok(c.get(`/inventory/lots/choices?itemId=${dye}&godownId=${sent.awayGodownId}`));
    expect(away.lots).toHaveLength(2);
    await c.ok(goods(o.id, 'return', [[dye, '1', { lots: [{ code: 'D1', quantity: '1' }] }]], '2026-06-11'));
    const done = await c.ok(finish(o.id, { quantity: '3', used: [{ itemId: dye, quantity: '5' }] }));
    expect(done.status).toBe('done');
    expect((await c.ok(c.get(`/inventory/lots/choices?itemId=${kurta}`))).lots).toMatchObject([{ code: o.code, quantity: '3.0000' }]);
    const lot = (await c.ok(c.get('/inventory/lots?show=all&search=D2'))).data[0];
    expect((await c.ok(c.get(`/inventory/lots/${lot.id}`))).history).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'production_out', source: expect.objectContaining({ type: 'job_move', number: o.code, party: 'Stitch House' }) })]));
  });
});

describe("a customer's material with us", () => {
  let id: string;

  it('never enters our stock; our own material used does leave it', async () => {
    const before = await stock(cloth);
    const o = await order({ side: 'received', partyId: customer, quantity: '5', rate: '30', materials: [{ itemId: cloth, quantity: '10' }] });
    id = o.id;
    const got = await c.ok(goods(id, 'material', [[cloth, '10']], '2026-06-10', { reference: 'BC-9' }));
    expect(got).toMatchObject({ moves: [{ challanNumber: null, reference: 'BC-9', lines: [{ unitCost: null }] }], materials: [{ out: '10' }] });
    const [threadBefore] = await stock(thread);
    const done = await c.ok(finish(id, { quantity: '5', used: [{ itemId: cloth, quantity: '9', lost: '0.5' }], own: [{ itemId: thread, quantity: '2' }] }));
    expect(done).toMatchObject({ finished: '5', ready: '5', delivered: '0', cost: { materials: '4.00', charge: '150.00', perUnit: null } });
    expect(await stock(cloth)).toEqual(before);
    expect(await stock(shirt)).toEqual([2, expect.any(Number)]);
    expect((await stock(thread))[0]).toBe(threadBefore! - 2);
    expect(await c.ok(c.get('/job-work/out?side=received'))).toMatchObject({ rows: [{ quantity: '0.5', value: null }], totalValue: null });
  });

  it('is handed over with a challan, no more than was finished', async () => {
    expect((await refusal(goods(id, 'deliver', [[shirt, '6']], '2026-06-14'))).reason).toBe('JOB_MORE_THAN_OUT');
    expect((await goods(id, 'deliver', [[cloth, '1']], '2026-06-14')).status).toBe(400);
    const part = await c.ok(goods(id, 'deliver', [[shirt, '5']], '2026-06-14'));
    expect(part).toMatchObject({ status: 'in_progress', delivered: '5', ready: '0' });
    const all = await c.ok(goods(id, 'return', [[cloth, '0.5']], '2026-06-14'));
    expect(all).toMatchObject({ status: 'done' });
    expect(all.moves[0].challanNumber).toMatch(/^JC-\d{5}$/);
    expect(await c.ok(c.get(`/job-work/moves/${all.moves[1].id}/challan`))).toMatchObject({ kind: 'deliver', to: { name: 'Brand Co' }, lines: [{ name: 'Shirt', quantity: '5', value: null }], total: null });
  });

  it('keeps our own material out of a job sent to a worker, and delivery too', async () => {
    const o = await order();
    await c.ok(goods(o.id, 'material', [[cloth, '20']]));
    expect(Object.keys((await refusal(finish(o.id, { quantity: '1', own: [{ itemId: thread, quantity: '1' }] }))).fieldIssues)).toEqual(['own']);
    expect((await refusal(goods(o.id, 'deliver', [[shirt, '1']], '2026-06-14'))).reason).toBe('MODULE_STATE_INVALID');
  });

  it('finds jobs by party, side and state', async () => {
    const codes = async (q: string) => (await c.ok(c.get(`/job-work/orders?${q}`))).data.map((o: { side: string }) => o.side);
    expect(await codes('status=all&search=brand')).toEqual(['received']);
    expect(new Set(await codes('status=all&side=sent'))).toEqual(new Set(['sent']));
    expect(await codes('status=cancelled')).toHaveLength(1);
  });
});

describe('who may do it', () => {
  it('hides costs from a store user and refuses a sales user', async () => {
    expect((await refusal((await h.as('sales-user')).get('/job-work/orders'))).code).toBe('FORBIDDEN');
    expect((await refusal((await h.as('store-user')).get('/job-work/orders'))).reason).toBe('MODULE_FEATURE_DISABLED');
  });
});
