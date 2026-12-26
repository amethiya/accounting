import { DEFAULT_CHEQUE_LAYOUT } from '@books/shared';
import forge from 'node-forge';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness } from './helpers/specialist.js';
import type { Harness, TestCompany } from './helpers/specialist.js';

/** T-6508 to T-6510: slips, cheques and signatures on paper. */
let h: Harness;
let c: TestCompany;
let other: TestCompany;
let bank: { id: string; ledgerId: string };
let rent: string;
let cash: string;

/** Drawing needs the PDF browser (`playwright install chromium`); without it only the rules are checked. */
const canDraw = await chromium.launch().then((b) => b.close().then(() => true), () => false);
const drawn = it.skipIf(!canDraw);

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const isPdf = (r: { status: number; body: Buffer }): boolean => r.status === 200 && r.body.subarray(0, 5).toString() === '%PDF-';
const signed = (pdf: Buffer): boolean => pdf.includes('/ByteRange') && pdf.includes('adbe.pkcs7.detached');

/** A certificate file made for this run only. */
function certificate(password: string, over: { days?: number; key?: boolean } = {}): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 400 * 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + (over.days ?? 300) * 86_400_000);
  const who = [{ name: 'commonName', value: 'Asha Test' }];
  cert.setSubject(who);
  cert.setIssuer([{ name: 'commonName', value: 'Test Authority' }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const asn1 = forge.pkcs12.toPkcs12Asn1(over.key === false ? null : keys.privateKey, [cert], password, { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary');
}

const pay = async (over: object = {}, post = true) => {
  const body = {
    date: '2025-06-10', cashBankLedgerId: bank.ledgerId, counterparty: { kind: 'ledger', ledgerId: rent }, amount: '12500.50',
    instrument: 'cheque', cheque: { number: String(100000 + Math.floor(Math.random() * 800000)), date: '2025-06-10' }, narration: 'June rent', ...over,
  };
  return (await c.ok(c.post('/banking/payments', { ...body, post, ...(post ? { confirmed: true } : {}) }))).document;
};

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  other = await h.company([]);
  [rent, cash] = [await c.ledgerId('Rent'), await c.ledgerId('Cash')];
  bank = await c.ok(c.post('/masters/bank-accounts', { name: 'HDFC Current', bankName: 'HDFC Bank', accountNumber: '50100012345678', ifsc: 'HDFC0000123' }));
}, 60_000);
afterAll(async () => h.close());

describe('slips', () => {
  drawn('print a payment, a receipt, a contra and any voucher', async () => {
    const payment = await pay();
    const receipt = (await c.ok(c.post('/banking/receipts', { date: '2025-06-11', cashBankLedgerId: cash, counterparty: { kind: 'ledger', ledgerId: rent }, amount: '900.00', instrument: 'cash', post: true, confirmed: true }))).document;
    const contra = (await c.ok(c.post('/banking/contras', { date: '2025-06-12', fromLedgerId: bank.ledgerId, toLedgerId: cash, amount: '500.00', instrument: 'bank_transfer' }))).document;
    for (const id of [payment.id, receipt.id, contra.id]) expect(isPdf(await c.file(`/banking/documents/${id}/pdf`))).toBe(true);
    expect(isPdf(await c.file(`/accounting/vouchers/${payment.voucher.id}/pdf?download=1`))).toBe(true);
    expect((await other.file(`/banking/documents/${payment.id}/pdf`)).status).toBe(404);
    expect((await other.file(`/accounting/vouchers/${payment.voucher.id}/pdf`)).status).toBe(404);
  }, 60_000);
});

describe('cheques', () => {
  drawn('are printed on the bank account\'s own layout, and every print is remembered', async () => {
    const doc = await pay();
    const before = await c.ok(c.get(`/banking/cheques/${doc.id}/print`));
    expect(before).toMatchObject({ payee: 'Rent', amount: '12500.50', words: 'Twelve Thousand Five Hundred and Fifty Paise Only', bankAccount: { id: bank.id }, layoutSaved: false, prints: [] });

    const layout = { ...DEFAULT_CHEQUE_LAYOUT, width: 210 };
    expect((await c.ok(c.get(`/banking/cheque-layouts/${bank.id}`))).saved).toBe(false);
    await c.ok(c.put(`/banking/cheque-layouts/${bank.id}`, { layout }));
    expect(await c.ok(c.get(`/banking/cheque-layouts/${bank.id}`))).toEqual({ bankAccountId: bank.id, layout, saved: true });
    expect((await other.get(`/banking/cheque-layouts/${bank.id}`)).status).toBe(404);
    expect((await c.put(`/banking/cheque-layouts/${bank.id}`, { layout: { ...layout, width: 5 } })).status).toBe(400);
    expect(isPdf(await c.file('/banking/cheque-layouts/sample', { layout }))).toBe(true);

    expect(isPdf(await c.file(`/banking/cheques/${doc.id}/print`, { payee: 'Asha Landlord', accountPayee: true }))).toBe(true);
    const after = await c.ok(c.get(`/banking/cheques/${doc.id}/print`));
    expect(after.layoutSaved).toBe(true);
    expect(after.prints).toMatchObject([{ payee: 'Asha Landlord' }]);
  }, 60_000);

  it('are refused for cash, a receipt and a cancelled payment', async () => {
    const byCash = await pay({ instrument: 'cash', cheque: undefined, cashBankLedgerId: cash });
    expect((await c.get(`/banking/cheques/${byCash.id}/print`)).body.error.reason).toBe('BANKING_CHEQUE_NOT_OURS');
    const doc = await pay();
    await c.ok(c.post(`/banking/payments/${doc.id}/void`, { expectedVersion: doc.version, reason: 'Wrong amount' }));
    expect((await c.get(`/banking/cheques/${doc.id}/print`)).body.error.reason).toBe('BANKING_CHEQUE_STATE_INVALID');
    expect((await c.post(`/banking/cheques/${doc.id}/print`, { payee: 'X', accountPayee: true })).status).toBe(409);
  }, 60_000);
});

describe('signatures', () => {
  it('take a picture and show who can see it', async () => {
    expect((await c.upload('/settings/signature/image', {}, [{ name: 's.png', content: Buffer.from('not a picture') }], 'put')).body.error.reason).toBe('SETTINGS_SIGNATURE_IMAGE_TYPE');
    expect((await c.upload('/settings/signature/image', {}, [{ name: 's.png', content: Buffer.concat([PNG, Buffer.alloc(600 * 1024)]) }], 'put')).status).toBe(413);
    const view = await c.ok(c.upload('/settings/signature/image', {}, [{ name: 's.png', content: PNG }], 'put'));
    expect(view.image).not.toBeNull();
    expect((await c.file('/settings/signature/image')).body.equals(PNG)).toBe(true);
    expect((await other.get('/settings/signature/image')).status).toBe(404);
    expect((await other.ok(other.get('/settings/signature'))).image).toBeNull();
  });

  it('refuse a certificate that cannot sign', async () => {
    const put = (content: Buffer, password: string) => c.upload('/settings/signature/certificate', { password }, [{ name: 'me.pfx', content }], 'put');
    expect((await put(certificate('right'), 'wrong')).body.error.reason).toBe('SETTINGS_CERTIFICATE_UNREADABLE');
    expect((await put(Buffer.from('hello'), 'x')).body.error.reason).toBe('SETTINGS_CERTIFICATE_UNREADABLE');
    expect((await put(certificate('right', { days: -5 }), 'right')).body.error.reason).toBe('SETTINGS_CERTIFICATE_EXPIRED');
    expect((await put(certificate('right', { key: false }), 'right')).body.error.reason).toBe('SETTINGS_CERTIFICATE_NO_KEY');
  });

  drawn('sign what is issued, never a draft or a cancelled one, and keep the certificate secret', async () => {
    const file = certificate('s3cret-words');
    const view = await c.ok(c.upload('/settings/signature/certificate', { password: 's3cret-words' }, [{ name: 'me.pfx', content: file }], 'put'));
    expect(view.certificate).toMatchObject({ name: 'Asha Test', issuer: 'Test Authority', inForce: true });

    const [row] = await c.sql<{ all: string }>('SELECT row_to_json(s)::text AS all FROM company_signatures s WHERE company_id = $1', [c.id]);
    expect(row!.all).not.toContain('s3cret-words');
    expect(row!.all).not.toContain(file.toString('base64').slice(0, 60));
    const [log] = await c.sql<{ all: string }>(`SELECT string_agg(a::text, '') AS all FROM audit_log a WHERE company_id = $1`, [c.id]);
    expect(log!.all).toContain('settings.signature_changed');
    expect(log!.all).not.toContain('s3cret-words');

    const doc = await pay();
    const pdf = await c.file(`/banking/documents/${doc.id}/pdf`);
    expect(isPdf(pdf)).toBe(true);
    expect(signed(pdf.body)).toBe(true);
    const draft = await pay({}, false);
    expect(signed((await c.file(`/banking/documents/${draft.id}/pdf`)).body)).toBe(false);
    await c.ok(c.post(`/banking/payments/${doc.id}/void`, { expectedVersion: doc.version, reason: 'Wrong' }));
    expect(signed((await c.file(`/banking/documents/${doc.id}/pdf`)).body)).toBe(false);

    // An expired certificate stops signing by itself; printing goes on.
    await c.sql(`UPDATE company_signatures SET valid_to = now() - interval '1 day' WHERE company_id = $1`, [c.id]);
    expect((await c.ok(c.get('/settings/signature'))).certificate.inForce).toBe(false);
    const later = await pay();
    const plain = await c.file(`/banking/documents/${later.id}/pdf`);
    expect([isPdf(plain), signed(plain.body)]).toEqual([true, false]);

    expect((await c.ok(c.del('/settings/signature/certificate'))).certificate).toBeNull();
    expect((await c.ok(c.del('/settings/signature/image'))).image).toBeNull();
  }, 90_000);

  it('are looked at by people who see settings and changed by people who edit them', async () => {
    const store = await h.as('store-user');
    expect((await store.del('/settings/signature/image')).status).toBe(403);
    expect((await store.upload('/settings/signature/certificate', { password: 'x' }, [{ name: 'me.pfx', content: PNG }], 'put')).status).toBe(403);
  });
});
