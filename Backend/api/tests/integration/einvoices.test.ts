import { createHash } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/files-env.js';
import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import { todayIst } from '../../src/modules/notifications/notifications.dates.js';

/**
 * T-7101, T-7102, T-7103: e-invoices by file and directly, and e-way bills made directly. A small server stands in for the
 * GST company: it keeps what it is asked and answers what the test says.
 */
interface Asked {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the GST company's own shape, asserted field by field
  body: any;
}
const asked: Asked[] = [];
let say: (a: Asked) => { status?: number; body: unknown };
let standIn: Server;
let h: Harness;
let c: TestCompany;
let buyer: string;
let steel: string;
const GSTIN = '27AAPFU0939F1ZV';
const KEY = 'test-token-0123456789';
const today = todayIst();
const indian = today.split('-').reverse().join('/');
const base = '/gst/einvoices';
const eway = '/gst/eway-bills';

const irnOf = (number: string): string => createHash('sha256').update(number).digest('hex');
const qrOf = (number: string, type = 'INV', irn = irnOf(number)): string =>
  `h.${Buffer.from(JSON.stringify({ iss: 'NIC', data: JSON.stringify({ SellerGstin: GSTIN, BuyerGstin: 'x', DocNo: number, DocTyp: type, DocDt: indian, TotInvVal: 1, ItemCnt: 1, MainHsnCode: '1', Irn: irn }) })).toString('base64url')}.s`;
const madeFor = (number: string) => ({ Success: 'Y', AckNo: 112010036563310, AckDt: `${today} 00:00:01`, Irn: irnOf(number), SignedInvoice: 'x', SignedQRCode: qrOf(number), Status: 'ACT' });
const refused = (code: string, message: string) => ({ Success: 'N', ErrorDetails: [{ error_code: code, error_message: message, error_source: 'NIC' }] });

const invoice = async (quantity = '100', customerId = buyer) => (await c.ok(c.post('/sales/invoices', { date: today, customerId, lines: [{ itemId: steel, quantity, rate: '500' }], post: true, confirmed: true }))).document as { id: string; number: string };
const detail = (id: string) => c.ok(c.get(`${base}/documents/${id}`));
const connection = async () => (await h.platform.get('/admin/gst-connection')).body;
const reasonOf = async (reply: Promise<{ body: { error?: { reason: string } } }>) => (await reply).body.error?.reason;

beforeAll(async () => {
  standIn = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (b: Buffer) => parts.push(b));
    req.on('end', () => {
      const text = Buffer.concat(parts).toString();
      const a = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, body: text ? (JSON.parse(text) as unknown) : null };
      asked.push(a);
      const { status = 200, body } = say(a);
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(typeof body === 'string' ? body : JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => standIn.listen(0, '127.0.0.1', resolve));
  process.env['GST_CONNECT_API_URL'] = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`;
  h = await startHarness();
  c = await h.company([]);
  await c.sql(`UPDATE gst_connection SET is_on = false, provider = 'sample', base_url = NULL, is_live = false, key_encrypted = NULL, key_ending = NULL, tested_at = NULL, test_ok = NULL`);
  buyer = (await c.ok(c.post('/masters/parties', { name: 'Pump House', partyType: 'customer', stateCode: '27', gstin: '27AAACR5055K1Z7', addressLine1: 'Plot 5', city: 'Pune', pincode: '411001' }))).id;
  steel = await c.item('Steel', { hsnCode: '730791', unit: 'KGS' });
}, 60_000);
afterAll(async () => {
  await c?.sql(`UPDATE gst_connection SET is_on = false, provider = 'sample', base_url = NULL, is_live = false, key_encrypted = NULL, key_ending = NULL, tested_at = NULL, test_ok = NULL`);
  await h?.close();
  standIn?.close();
});

describe('e-invoices by file', () => {
  let one: { id: string; number: string };
  let two: { id: string; number: string };

  it('asks for none until the company says so, and never for a buyer without GSTIN', async () => {
    one = await invoice();
    expect(await detail(one.id)).toMatchObject({ status: 'not_needed', problems: [], version: null });
    expect(await c.ok(c.get(`${base}/setup`))).toMatchObject({ on: false, registered: true, addressComplete: false, rules: { turnoverLimit: '50000000.00', lateDays: 30, cancelHours: 24 }, connection: { available: false, on: false } });
    expect((await c.put(`${base}/settings`, { on: true, fromDate: null, timeLimit: false })).status).toBe(400);
    await c.ok(c.put(`${base}/settings`, { on: true, fromDate: today, timeLimit: false }));
    expect(await detail(one.id)).toMatchObject({ status: 'needed', problems: ['company_address'], details: { buyerPlace: 'Pune', buyerPincode: '411001' } });
    const walkIn = (await c.ok(c.post('/masters/parties', { name: 'Walk in', partyType: 'customer', stateCode: '27' }))).id;
    const small = await invoice('1', walkIn);
    expect((await c.get(`${base}/documents/${small.id}`)).status).toBe(404);
  });

  it('puts the ready ones in one file', async () => {
    expect(await reasonOf(c.get(`${base}/file?ids=${one.id}`))).toBe('EINVOICE_NOT_READY');
    await c.sql(`UPDATE companies SET address_line1 = 'Gat 118, Chakan', city = 'Pune', pincode = '410501' WHERE id = $1`, [c.id]);
    two = await invoice('10');
    const file = await c.ok(c.get(`${base}/file?ids=${one.id},${two.id}`));
    expect(file).toHaveLength(2);
    expect(file[0]).toMatchObject({ Version: '1.1', DocDtls: { Typ: 'INV', No: one.number, Dt: indian }, SellerDtls: { Gstin: GSTIN, Pin: 410501 }, BuyerDtls: { Gstin: '27AAACR5055K1Z7', Loc: 'Pune' }, ValDtls: { AssVal: 50000, CgstVal: 4500, SgstVal: 4500, TotInvVal: 59000 } });
    expect((await detail(one.id)).fileMadeAt).not.toBeNull();
    const list = await c.ok(c.get(`${base}?from=${today}&to=${today}`));
    expect(list.counts).toEqual({ needed: 2, done: 0, cancelled: 0, not_needed: 0 });
  });

  it('changes the details, and wants a PIN code for a buyer in India', async () => {
    const { details, version } = await detail(two.id);
    expect((await c.put(`${base}/documents/${two.id}`, { ...details, buyerPincode: null, version })).status).toBe(400);
    const saved = await c.ok(c.put(`${base}/documents/${two.id}`, { ...details, supply: 'sez', version }));
    expect(saved).toMatchObject({ problems: ['sez_tax'], fileMadeAt: null, details: { supply: 'sez' } });
    expect(await reasonOf(c.put(`${base}/documents/${two.id}`, { ...details, version }))).toBe('MODULE_VERSION_CONFLICT');
    await c.ok(c.put(`${base}/documents/${two.id}`, { ...details, version: saved.version }));
  });

  it('reads the answer and puts each number on its own document', async () => {
    const answer = [
      { AckNo: 112010036563310, AckDt: `${today} 10:00:00`, Irn: irnOf(one.number), SignedQRCode: qrOf(one.number), DocDtls: { Typ: 'INV', No: one.number } },
      { AckNo: 112010036563311, AckDt: `${today} 10:00:00`, Irn: irnOf(two.number), SignedQRCode: qrOf(one.number), DocDtls: { Typ: 'INV', No: two.number } },
      { AckNo: 112010036563312, AckDt: `${today} 10:00:00`, Irn: irnOf('z'), DocDtls: { Typ: 'INV', No: 'NOT-OURS' } },
    ];
    const send = (content: string) => c.upload(`${base}/answer`, {}, [{ name: 'answer.json', content: Buffer.from(content) }]);
    expect(await c.ok(send(JSON.stringify(answer)))).toEqual({ saved: 1, withoutQr: 0, skipped: [{ number: two.number, why: 'different' }, { number: 'NOT-OURS', why: 'unknown_document' }] });
    expect(await detail(one.id)).toMatchObject({ status: 'done', irn: irnOf(one.number), ackNumber: '112010036563310', hasQr: true, practice: false, source: 'typed' });
    expect(await c.ok(send(JSON.stringify(answer.slice(0, 1))))).toMatchObject({ saved: 0, skipped: [{ why: 'already_saved' }] });
    expect(await reasonOf(send('nothing here'))).toBe('EINVOICE_ANSWER_UNREADABLE');
  });

  it('takes a typed number, with the right QR code or none', async () => {
    const { version } = await detail(two.id);
    const body = { irn: irnOf(two.number), ackNumber: '112010036563311', ackDate: today, version };
    expect(await reasonOf(c.post(`${base}/documents/${two.id}/number`, { ...body, signedQr: qrOf(one.number) }))).toBe('EINVOICE_QR_DIFFERENT');
    expect(await reasonOf(c.post(`${base}/documents/${two.id}/number`, { ...body, signedQr: 'abc' }))).toBe('EINVOICE_QR_UNREADABLE');
    expect(await reasonOf(c.post(`${base}/documents/${two.id}/number`, { ...body, irn: irnOf(one.number) }))).toBe('EINVOICE_NUMBER_USED');
    const saved = await c.ok(c.post(`${base}/documents/${two.id}/number`, body));
    expect(saved).toMatchObject({ status: 'done', hasQr: false });
    const complete = await c.ok(c.post(`${base}/documents/${two.id}/number`, { ...body, signedQr: qrOf(two.number), version: saved.version }));
    expect(complete.hasQr).toBe(true);
    expect((await c.file(`/sales/invoices/${two.id}/pdf`)).body.subarray(0, 4).toString()).toBe('%PDF');
  }, 60_000);

  it('holds the invoice until the e-invoice is cancelled, and never reports it again', async () => {
    const doc = await c.ok(c.get(`/sales/invoices/${two.id}`));
    expect(await reasonOf(c.post(`/sales/invoices/${two.id}/void`, { expectedVersion: doc.version, reason: 'Wrong' }))).toBe('EINVOICE_LIVE');
    const now = await detail(two.id);
    const gone = await c.ok(c.post(`${base}/documents/${two.id}/cancel`, { reasonCode: 'mistake', reason: 'Wrong rate', version: now.version }));
    expect(gone).toMatchObject({ status: 'cancelled', cancelReason: 'Wrong rate' });
    expect(asked).toHaveLength(0);
    expect(await reasonOf(c.get(`${base}/file?ids=${two.id}`))).toBe('EINVOICE_NOT_READY');
    await c.ok(c.post(`/sales/invoices/${two.id}/void`, { expectedVersion: doc.version, reason: 'Wrong' }));
  });
});

describe('the direct connection', () => {
  const place = async () => (await c.ok(c.post(`${eway}/places`, { name: 'Main godown', address: 'Gat 118', place: 'Pune', pincode: '410501', stateCode: '27', registered: true }))).places[0].id as string;
  const travel = (placeId: string, over: object = {}) => ({ placeId, toAddress: 'Plot 5', toPlace: 'Pune', toPincode: '411001', toStateCode: '27', mode: 'road', distanceKm: '35', vehicleNumber: 'MH12AB1234', ...over });
  let placeId: string;

  it('belongs to the platform, and a company chooses to use it', async () => {
    expect((await c.get('/admin/gst-connection')).status).toBe(403);
    expect(await reasonOf(c.put('/gst/connection', { on: true }))).toBe('GST_CONNECT_OFF');
    const first = await invoice();
    expect(await reasonOf(c.post(`${base}/documents/${first.id}/generate`))).toBe('GST_CONNECT_OFF');
    await c.ok(h.platform.put('/admin/gst-connection/switch', { on: true }));
    expect(await c.ok(c.put('/gst/connection', { on: true }))).toEqual({ available: true, on: true, provider: 'sample', practice: true });
    placeId = await place();
  });

  it('gives practice numbers that nobody can take for real ones', async () => {
    const doc = await invoice();
    await c.ok(c.put(`${eway}/documents/${doc.id}`, travel(placeId)));
    expect(await reasonOf(c.post(`${eway}/documents/${doc.id}/generate`))).toBe('EWAY_BILL_NEEDS_EINVOICE');
    const made = await c.ok(c.post(`${base}/documents/${doc.id}/generate`));
    expect(made).toMatchObject({ status: 'done', practice: true, source: 'direct', irn: expect.stringMatching(/^PRACTICE-/) });
    const bill = await c.ok(c.post(`${eway}/documents/${doc.id}/generate`));
    expect(bill).toMatchObject({ status: 'done', bill: { practice: true, number: expect.stringMatching(/^PRACTICE-/) } });
    expect(asked).toHaveLength(0);
    // It holds nothing back.
    const again = await c.ok(c.post(`${base}/documents/${doc.id}/cancel`, { reasonCode: 'other', reason: 'Practice', version: made.version }));
    expect(again).toMatchObject({ status: 'needed', irn: null, practice: false });
    await c.ok(c.post(`${base}/documents/${doc.id}/generate`));
    const full = await c.ok(c.get(`/sales/invoices/${doc.id}`));
    await c.ok(c.post(`/sales/invoices/${doc.id}/void`, { expectedVersion: full.version, reason: 'Practice' }));
  });

  it('needs a key that works before it is switched on, and throws practice numbers away', async () => {
    const doc = await invoice();
    await c.ok(c.post(`${base}/documents/${doc.id}/generate`));
    const { version } = await connection();
    const live = await c.ok(h.platform.put('/admin/gst-connection', { version, provider: 'cleartax', baseUrl: 'https://api.example.test', isLive: true }));
    expect(live).toMatchObject({ on: false, provider: 'cleartax', keyEnding: null, tested: null, companies: expect.any(Number) });
    expect(await detail(doc.id)).toMatchObject({ status: 'needed', irn: null, practice: false });
    expect(await reasonOf(h.platform.put('/admin/gst-connection/switch', { on: true }))).toBe('GST_CONNECT_NOT_READY');
    expect(JSON.stringify(await c.ok(h.platform.put('/admin/gst-connection/key', { key: KEY })))).not.toContain(KEY);
    say = () => ({ status: 401, body: { error: 'no' } });
    expect(await c.ok(h.platform.post('/admin/gst-connection/test'))).toMatchObject({ ok: false, problem: 'key', settings: { tested: { ok: false } } });
    expect(await reasonOf(h.platform.put('/admin/gst-connection/switch', { on: true }))).toBe('GST_CONNECT_NOT_READY');
    say = () => ({ body: refused('2148', 'Requested IRN data is not available') });
    expect(await c.ok(h.platform.post('/admin/gst-connection/test'))).toMatchObject({ ok: true, problem: null });
    expect(asked.at(-1)).toMatchObject({ method: 'GET', headers: { 'x-cleartax-auth-token': KEY } });
    expect(asked.at(-1)!.headers['gstin']).toBeUndefined();
    await c.ok(h.platform.put('/admin/gst-connection/switch', { on: true }));
    expect(await c.ok(c.get('/gst/connection'))).toMatchObject({ available: true, on: true, practice: false });
    const [row] = await c.sql<{ key: string }>('SELECT key_encrypted AS key FROM gst_connection');
    expect(row!.key).not.toContain(KEY);
  });

  it('sends an invoice and keeps the number, the code and the time', async () => {
    const doc = await invoice();
    say = () => ({ body: madeFor(doc.number) });
    const made = await c.ok(c.post(`${base}/documents/${doc.id}/generate`));
    expect(made).toMatchObject({ status: 'done', irn: irnOf(doc.number), ackNumber: '112010036563310', hasQr: true, practice: false, source: 'direct' });
    expect(asked.at(-1)).toMatchObject({ method: 'POST', url: '/einv/v1/govt/api/Invoice/', headers: { gstin: GSTIN, 'x-cleartax-product': 'EInvoice' }, body: { DocDtls: { No: doc.number } } });
    expect(await reasonOf(c.post(`${base}/documents/${doc.id}/generate`))).toBe('EINVOICE_NOT_READY');
  });

  it('passes a refusal on in the government\'s words, and says when no clear answer came', async () => {
    const doc = await invoice();
    const generate = () => c.post(`${base}/documents/${doc.id}/generate`);
    say = () => ({ body: refused('3028', 'GSTIN is not present in invoice system') });
    const no = await generate();
    expect(no.body.error).toMatchObject({ reason: 'GST_CONNECT_REFUSED', params: { message: 'GSTIN is not present in invoice system' } });
    say = () => ({ status: 401, body: {} });
    expect(await reasonOf(generate())).toBe('GST_CONNECT_KEY');
    say = () => ({ status: 500, body: 'oops' });
    expect(await reasonOf(generate())).toBe('GST_CONNECT_NO_ANSWER');
    say = () => ({ body: '<html>' });
    expect(await reasonOf(generate())).toBe('GST_CONNECT_NO_ANSWER');
    // A number that belongs to some other invoice is not saved.
    say = () => ({ body: madeFor('SOMETHING-ELSE') });
    expect(await reasonOf(generate())).toBe('GST_CONNECT_NO_ANSWER');
    expect((await detail(doc.id)).status).toBe('needed');
    // Made earlier, with the answer lost on the way.
    say = (a) => (a.method === 'GET' ? { body: madeFor(doc.number) } : { body: { ...refused('2150', 'Duplicate IRN'), Info: [{ InfCd: 'DUPIRN', Desc: { AckNo: 1, AckDt: today, Irn: irnOf(doc.number) } }] } });
    expect(await c.ok(generate())).toMatchObject({ status: 'done', irn: irnOf(doc.number) });
    expect(asked.at(-1)!.url).toBe(`/einv/v1/govt/api/Invoice/irn/${irnOf(doc.number)}`);
  });

  it('makes, changes and cancels the e-way bill, and then the e-invoice', async () => {
    const doc = await invoice();
    say = () => ({ body: madeFor(doc.number) });
    const einvoice = await c.ok(c.post(`${base}/documents/${doc.id}/generate`));
    const transporter = (await c.ok(c.post(`${eway}/transporters`, { name: 'Fast Roads', transporterId: '27AAACF1234C1Z5' }))).transporters[0].id;
    await c.ok(c.put(`${eway}/documents/${doc.id}`, travel(placeId, { vehicleNumber: null, transporterId: transporter })));
    say = () => ({ body: { Success: 'Y', EwbNo: 181000001234, EwbDt: `${today} 11:00:00`, EwbValidTill: null } });
    const made = await c.ok(c.post(`${eway}/documents/${doc.id}/generate`));
    expect(made).toMatchObject({ status: 'done', bill: { number: '181000001234', source: 'direct', practice: false, validUntil: null } });
    expect(asked.at(-1)).toMatchObject({ url: '/einv/v1/govt/api/einvewb/ewaybill', body: { Irn: irnOf(doc.number), TransId: '27AAACF1234C1Z5', Distance: 35 } });
    expect(asked.at(-1)!.body).not.toHaveProperty('VehNo');
    expect(await reasonOf(c.post(`${eway}/documents/${doc.id}/number`, { number: '181000009999', date: today, version: made.bill.version }))).toBe('MODULE_STATE_INVALID');

    say = () => ({ body: { EwbNumber: 181000001234, UpdatedDate: `${indian} 12:00:00 PM`, ValidUpto: `${indian} 11:59:00 PM` } });
    const vehicle = { vehicleNumber: 'mh 14 xy 9', fromPlace: 'Pune', fromStateCode: '27', reason: 'first', remark: 'First vehicle' };
    expect((await c.post(`${eway}/documents/${doc.id}/vehicle`, { ...vehicle, vehicleNumber: '1', version: made.bill.version })).status).toBe(400);
    const moved = await c.ok(c.post(`${eway}/documents/${doc.id}/vehicle`, { ...vehicle, version: made.bill.version }));
    expect(moved.bill).toMatchObject({ vehicleNumber: 'MH14XY9', validUntil: today });
    expect(asked.at(-1)!.body).toMatchObject({ EwbNumber: 181000001234, ReasonCode: 'FIRST_TIME', VehNo: 'MH14XY9', DocumentDate: indian });

    const cancelIt = { reasonCode: 'order_cancelled', reason: 'Order cancelled' };
    expect(await reasonOf(c.post(`${base}/documents/${doc.id}/cancel`, { ...cancelIt, version: einvoice.version }))).toBe('EWAY_BILL_LIVE');
    say = () => ({ body: { ewbStatus: null, errorDetails: { error_code: '312', error_message: 'This e-way bill was verified' } } });
    expect(await reasonOf(c.post(`${eway}/documents/${doc.id}/cancel`, { ...cancelIt, version: moved.bill.version }))).toBe('GST_CONNECT_REFUSED');
    say = () => ({ body: { ewbNumber: 181000001234, ewbStatus: 'CANCELLED' } });
    expect(await c.ok(c.post(`${eway}/documents/${doc.id}/cancel`, { ...cancelIt, version: moved.bill.version }))).toMatchObject({ bill: null, history: [{ number: '181000001234' }] });
    expect(asked.at(-1)!.body).toMatchObject({ ewbNo: 181000001234, cancelRsnCode: 'ORDER_CANCELLED' });

    say = () => ({ body: { Success: 'Y', Irn: irnOf(doc.number), CancelDate: `${today} 13:00:00` } });
    expect(await c.ok(c.post(`${base}/documents/${doc.id}/cancel`, { ...cancelIt, version: einvoice.version }))).toMatchObject({ status: 'cancelled' });
    expect(asked.at(-1)!.body).toEqual({ irn: irnOf(doc.number), CnlRsn: '3', CnlRem: 'Order cancelled' });
  });

  it('will not cancel through the connection after the time the rules give', async () => {
    const doc = await invoice();
    say = () => ({ body: madeFor(doc.number) });
    const made = await c.ok(c.post(`${base}/documents/${doc.id}/generate`));
    await c.sql(`UPDATE einvoices SET ack_at = now() - interval '25 hours' WHERE document_id = $1`, [doc.id]);
    const before = asked.length;
    expect(await reasonOf(c.post(`${base}/documents/${doc.id}/cancel`, { reasonCode: 'mistake', reason: 'Late', version: made.version }))).toBe('EINVOICE_TOO_LATE');
    expect(asked).toHaveLength(before);
  });

  it('makes the e-way bill of a challan without an e-invoice', async () => {
    const settings = await c.ok(c.get('/settings'));
    await c.ok(c.put('/settings/features', { expectedVersion: settings.version, features: [{ key: 'delivery_challans', enabled: true }] }));
    const draft = (await c.ok(c.post('/sales/challans', { date: today, customerId: buyer, lines: [{ itemId: steel, quantity: '100', rate: '900' }] }))).document;
    const challan = (await c.ok(c.post(`/sales/challans/${draft.id}/issue`, { expectedVersion: draft.version }))).document;
    await c.ok(c.put(`${eway}/documents/${challan.id}`, travel(placeId, { reason: 'job_work' })));
    say = () => ({ body: [{ ewb_status: 'GENERATED', govt_response: { Success: 'Y', EwbNo: 181000005555, EwbDt: `${today} 11:00:00`, EwbValidTill: `${today} 23:59:00` } }] });
    expect(await c.ok(c.post(`${eway}/documents/${challan.id}/generate`))).toMatchObject({ bill: { number: '181000005555', validUntil: today } });
    expect(asked.at(-1)).toMatchObject({ method: 'PUT', url: '/einv/v3/ewaybill/generate', body: { DocumentType: 'CHL', SubSupplyType: 'JOB_WORK', TransMode: 'ROAD', ItemList: [{ HsnCd: '730791', Unit: 'KGS' }] } });
  });

  it('an auditor reads and changes nothing', async () => {
    const auditor = await h.as('auditor');
    expect((await auditor.get(`${base}?from=${today}&to=${today}`)).status).toBe(200);
    expect((await auditor.put(`${base}/settings`, { on: false, fromDate: null, timeLimit: false })).status).toBe(403);
    expect((await auditor.put('/gst/connection', { on: true })).status).toBe(403);
  });
});
