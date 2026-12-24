import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

/** T-6402: when the answer is lost and the person saves again, a stock document must not be made twice. */
let h: Harness;
let c: TestCompany;
let other: TestCompany;
let pen: string;
let store: string;
let shop: string;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['inventory', 'multi_godown']);
  other = await h.company(['inventory']);
  store = (await c.ok(c.get('/inventory/godowns'))).data.find((g: { isDefault: boolean }) => g.isDefault).id;
  shop = (await c.ok(c.post('/inventory/godowns', { name: 'Shop' }))).id;
  pen = await c.item('Pen');
}, 60_000);
afterAll(() => h.close());

const adjustment = (over: object = {}) => ({ date: '2026-06-01', lines: [{ itemId: pen, godownId: store, direction: 'in', quantity: '10', reason: 'excess' }], ...over });
const transfer = (over: object = {}) => ({ date: '2026-06-02', fromGodownId: store, toGodownId: shop, lines: [{ itemId: pen, quantity: '4' }], ...over });

describe.each([
  { path: '/inventory/adjustments', name: 'adjustment', body: adjustment },
  { path: '/inventory/transfers', name: 'transfer', body: transfer },
])('sending a stock $name again', ({ path, name, body }) => {
  const count = async (): Promise<number> => (await c.ok(c.get(`${path}?pageSize=200`))).data.length;

  it('gives back the first one, also when it was posted at once', async () => {
    const before = await count();
    const key = randomUUID();
    const first = await c.post(path, body({ post: true }), key);
    expect([first.status, first.body[name].status]).toEqual([201, 'posted']);
    const again = await c.post(path, body({ post: true }), key);
    expect([again.status, again.body[name].id, again.body[name].number]).toEqual([200, first.body[name].id, first.body[name].number]);
    expect(again.body.replayed).toBeUndefined();
    expect(await count()).toBe(before + 1);
  });

  it('makes one document when both requests arrive together', async () => {
    const before = await count();
    const key = randomUUID();
    const both = await Promise.all([c.post(path, body(), key), c.post(path, body(), key)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await count()).toBe(before + 1);
  });

  it('refuses the same key with other content, and a new key makes a new document', async () => {
    const before = await count();
    const key = randomUUID();
    await c.ok(c.post(path, body(), key));
    const changed = await c.post(path, body({ narration: 'Changed' }), key);
    expect([changed.status, changed.body.error.reason]).toEqual([409, 'INVENTORY_IDEMPOTENCY_MISMATCH']);
    await c.ok(c.post(path, body()));
    expect(await count()).toBe(before + 2);
  });
});

it('a key used in one company means nothing in another', async () => {
  const key = randomUUID();
  await c.ok(c.post('/inventory/adjustments', adjustment(), key));
  const item = await other.item('Pencil');
  const godown = (await other.ok(other.get('/inventory/godowns'))).data[0].id;
  const reply = await other.post('/inventory/adjustments', { date: '2026-06-01', lines: [{ itemId: item, godownId: godown, direction: 'in', quantity: '1', reason: 'excess' }] }, key);
  expect(reply.status).toBe(201);
});
