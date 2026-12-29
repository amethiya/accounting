import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { todayIst } from '../../src/modules/notifications/notifications.dates.js';

/** T-6706: which invoices need an e-way bill, their details, the portal's file, and the number that comes back. */
let h: Harness;
let c: TestCompany;
let buyer: string;
let steel: string;
let service: string;
const today = todayIst();
const base = '/gst/eway-bills';
type Line = { itemId: string; quantity: string; rate: string };
const invoice = async (lines: Line[]) => {
  const made = await c.ok(c.post('/sales/invoices', { date: today, customerId: buyer, lines, post: true, confirmed: true }));
  return made.document.id as string;
};
const list = async (extra = '') => c.ok(c.get(`${base}?from=${today}&to=${today}${extra}`));
const statusOf = async (id: string) => (await list()).data.find((r: { documentId: string }) => r.documentId === id)?.status;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  buyer = (await c.ok(c.post('/masters/parties', { name: 'Pump House', partyType: 'customer', stateCode: '27', addressLine1: 'Plot 5', city: 'Pune', pincode: '411001' }))).id;
  steel = await c.item('Steel', { hsnCode: '7307', unit: 'KGS' });
  service = await c.item('Fitting', { itemType: 'service', hsnCode: '998311', unit: 'NOS' });
}, 60_000);
afterAll(() => h.close());

describe('e-way bills', () => {
  let big: string;
  let small: string;
  let place: string;
  let transporter: string;

  it('asks for one only when the goods are worth more than the limit', async () => {
    big = await invoice([{ itemId: steel, quantity: '100', rate: '500' }]);
    small = await invoice([{ itemId: steel, quantity: '10', rate: '500' }, { itemId: service, quantity: '1', rate: '90000' }]);
    const only = await invoice([{ itemId: service, quantity: '1', rate: '90000' }]);
    expect(await statusOf(big)).toBe('needed');
    expect(await statusOf(small)).toBe('not_needed');
    expect(await statusOf(only)).toBeUndefined();
    expect((await list('&status=needed')).data).toHaveLength(1);
    expect((await list()).counts).toEqual({ needed: 1, ready: 0, done: 0, not_needed: 1 });
  });

  it('follows the limit the company sets for its own state', async () => {
    await c.ok(c.put(`${base}/settings`, { ownStateLimit: '100000' }));
    expect(await statusOf(big)).toBe('not_needed');
    await c.ok(c.put(`${base}/settings`, { ownStateLimit: null }));
    expect(await statusOf(big)).toBe('needed');
  });

  it('keeps dispatch addresses and transporters, one address being the usual one', async () => {
    const body = { name: 'Main godown', address: 'Gat 118', place: 'Pune', pincode: '410501', stateCode: '27', registered: true };
    const first = await c.ok(c.post(`${base}/places`, body));
    expect(first.places[0]).toMatchObject({ isDefault: true, registered: true });
    expect((await c.post(`${base}/places`, body)).body.error.reason).toBe('MODULE_NAME_TAKEN');
    const second = await c.ok(c.post(`${base}/places`, { ...body, name: 'Port shed', registered: false, isDefault: true }));
    expect(second.places.map((p: { name: string; isDefault: boolean }) => [p.name, p.isDefault])).toEqual([['Port shed', true], ['Main godown', false]]);
    place = second.places[0].id;
    expect((await c.post(`${base}/transporters`, { name: 'Fast Roads', transporterId: '27ABC' })).status).toBe(400);
    transporter = (await c.ok(c.post(`${base}/transporters`, { name: 'Fast Roads', transporterId: '27aaacf1234c1z5' }))).transporters[0].id;
  });

  const details = () => ({ placeId: place, toAddress: 'Plot 5', toPlace: 'Pune', toPincode: '411001', toStateCode: '27', mode: 'road', distanceKm: '35', vehicleNumber: 'mh 12 ab 1234', transporterId: transporter });

  it('saves the details and puts them in the file', async () => {
    const start = await c.ok(c.get(`${base}/documents/${big}`));
    expect(start.suggested).toMatchObject({ toPlace: 'Pune', toPincode: '411001', toStateCode: '27' });
    expect((await c.get(`${base}/file?ids=${big}`)).body.error.reason).toBe('EWAY_BILL_NOT_READY');
    expect((await c.put(`${base}/documents/${big}`, { ...details(), vehicleNumber: null, transporterId: null })).status).toBe(400);
    const saved = await c.ok(c.put(`${base}/documents/${big}`, details()));
    expect(saved).toMatchObject({ status: 'ready', bill: { vehicleNumber: 'MH12AB1234', transporterName: 'Fast Roads', version: 1 } });
    const file = await c.ok(c.get(`${base}/file?ids=${big}`));
    expect(file.billLists).toHaveLength(1);
    expect(file.billLists[0]).toMatchObject({ transType: 3, totalValue: 50000, cgstValue: 4500, sgstValue: 4500, OthValue: 0, totInvValue: 59000, transporterId: '27AAACF1234C1Z5', toGstin: 'URP', mainHsnCode: 7307 });
    expect((await c.ok(c.get(`${base}/documents/${big}`))).bill.fileMadeAt).not.toBeNull();
  });

  it('stores the number, and the invoice cannot be cancelled under it', async () => {
    const done = await c.ok(c.post(`${base}/documents/${big}/number`, { number: '1812 0000 1234', date: today, validUntil: today, version: 1 }));
    expect(done).toMatchObject({ status: 'done', bill: { number: '181200001234' } });
    expect((await c.put(`${base}/documents/${big}`, { ...details(), version: done.bill.version })).body.error.reason).toBe('MODULE_STATE_INVALID');
    const doc = await c.ok(c.get(`/sales/invoices/${big}`));
    const refused = await c.post(`/sales/invoices/${big}/void`, { expectedVersion: doc.version, reason: 'Wrong' });
    expect(refused.body.error.reason).toBe('EWAY_BILL_LIVE');

    await c.ok(c.put(`${base}/documents/${small}`, details()));
    expect((await c.post(`${base}/documents/${small}/number`, { number: '181200001234', date: today, version: 1 })).body.error.reason).toBe('EWAY_BILL_NUMBER_USED');
  });

  it('cancelling keeps the old one and asks again', async () => {
    const now = await c.ok(c.get(`${base}/documents/${big}`));
    const after = await c.ok(c.post(`${base}/documents/${big}/cancel`, { reasonCode: 'mistake', reason: 'Truck changed', version: now.bill.version }));
    expect(after).toMatchObject({ status: 'needed', bill: null });
    expect(after.history[0]).toMatchObject({ number: '181200001234', cancelReason: 'Truck changed' });
    const doc = await c.ok(c.get(`/sales/invoices/${big}`));
    await c.ok(c.post(`/sales/invoices/${big}/void`, { expectedVersion: doc.version, reason: 'Wrong' }));
    expect(await statusOf(big)).toBeUndefined();
  });

  it('an auditor reads and changes nothing', async () => {
    const auditor = await h.as('auditor');
    expect((await auditor.get(`${base}?from=${today}&to=${today}`)).status).toBe(200);
    expect((await auditor.put(`${base}/documents/${small}`, details())).status).toBe(403);
  });
});
