import type { CustomerLoginSecret } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Client, Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { TEST_STORAGE } from './helpers/files-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import type * as Queues from '../../src/jobs/queues.js';
import type * as WhatsAppService from '../../src/modules/whatsapp/whatsapp.service.js';

/**
 * Bills by WhatsApp from end to end, with a small server standing in for WhatsApp: it signs what it sends the way Meta
 * does, hands out files in two steps, and keeps the answers it is given.
 */
const SECRET = 'app-secret';
const NUMBER_ID = '1090';
const files = new Map<string, { bytes: Buffer; mime: string }>();
const answers: { to: string; text: string }[] = [];
let brokenFiles = false;
let badAuth = 0;
let standIn: Server;

let app: FastifyInstance;
let db: Client;
let pool: Pool;
let service: typeof WhatsAppService;
let queue: typeof Queues;
let firmId: string;
let ownerToken: string;
const company = { alpha: '', beta: '' };
const mobile = (): string => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
const ravi = mobile(); // Alpha only
const meena = mobile(); // Alpha and Beta

function startStandIn(): Promise<string> {
  standIn = createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer wa-token') badAuth += 1;
    const base = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`;
    const [, first = '', second = ''] = (req.url ?? '').split('/');
    if (req.method === 'POST' && first === NUMBER_ID && second === 'messages') {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        const m = JSON.parse(body) as { to: string; text: { body: string } };
        answers.push({ to: m.to, text: m.text.body });
        res.setHeader('Content-Type', 'application/json').end('{"messages":[{"id":"x"}]}');
      });
      return;
    }
    if (brokenFiles) return void res.writeHead(500).end();
    const file = files.get(first === 'file' ? second : first);
    if (!file) return void res.writeHead(404).end();
    if (first === 'file') return void res.setHeader('Content-Type', file.mime).end(file.bytes);
    res.setHeader('Content-Type', 'application/json').end(JSON.stringify({ url: `${base}/file/${first}`, mime_type: file.mime }));
  });
  return new Promise((resolve) => standIn.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(standIn.address() as AddressInfo).port}`)));
}

const photo = (bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(300)]), mime = 'image/jpeg'): string => {
  const id = randomUUID();
  files.set(id, { bytes, mime });
  return id;
};
const image = (caption?: string, mediaId = photo()) => ({ type: 'image', image: { id: mediaId, mime_type: 'image/jpeg', ...(caption ? { caption } : {}) } });
const text = (body: string) => ({ type: 'text', text: { body } });

const payload = (from: string, messages: object[], numberId = NUMBER_ID) =>
  JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: numberId }, messages: messages.map((m) => ({ id: `wamid.${randomUUID()}`, from: `91${from}`, timestamp: '1', ...m })) } }] }] });
const post = (body: string, signature = `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`) =>
  request(app.server).post('/api/v1/whatsapp/webhook').set('Content-Type', 'application/json').set('X-Hub-Signature-256', signature).send(body);

/** Delivers messages one by one and works on them as the background job does, then sends the answer. */
async function say(from: string, ...messages: object[]): Promise<string[]> {
  answers.length = 0;
  const people = new Set<string>();
  for (const m of messages) {
    expect((await post(payload(from, [m]))).status).toBe(200);
    const todo = await service.pending(pool);
    while (todo.length > 0) {
      const outcome = await service.handleMessage(pool, todo.shift()!);
      if (outcome.then === 'say') await service.reply(outcome.to, outcome.text);
      if (outcome.then === 'stranger') await service.reply(outcome.to, service.strangerText());
      if (outcome.then === 'answer') {
        people.add(outcome.userId);
        todo.push(...outcome.again);
      }
    }
  }
  for (const userId of people) await service.answer(pool, userId);
  return answers.map((a) => a.text);
}
const papers = async (companyId = company.alpha) =>
  (await db.query<{ kind: string; period: string; source: string; note: string | null; name: string }>(`SELECT kind, period, source, note, file_name AS name FROM customer_uploads WHERE company_id = $1 AND deleted_at IS NULL ORDER BY created_at`, [companyId])).rows;

beforeAll(async () => {
  Object.assign(process.env, { WHATSAPP_NUMBER: '919876543210', WHATSAPP_PHONE_NUMBER_ID: NUMBER_ID, WHATSAPP_ACCESS_TOKEN: 'wa-token', WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: 'our-own-secret-word', WHATSAPP_API_URL: await startStandIn() });
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  await db.query("UPDATE whatsapp_messages SET state = 'ignored' WHERE state = 'received'");
  pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'], max: 3 });
  const own = await createForeignFixtures(db, 'whatsapp');
  firmId = own.foreignCaFirmId;
  const owner = await createScopedUser(db, { tag: 'whatsapp-owner', roleSlug: 'ca-owner', scopeType: 'ca_firm', scopeId: firmId });
  for (const [key, name] of [['alpha', 'Alpha Traders'], ['beta', 'Beta Stores']] as const) {
    company[key] = (await db.query<{ id: string }>(`INSERT INTO companies (name, partner_id, ca_firm_id, state_code) VALUES ($1, $2, $3, '27') RETURNING id`, [name, own.foreignPartnerId, firmId])).rows[0]!.id;
    await db.query(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3)`, [firmId, company[key], own.foreignPartnerId]);
  }
  const { buildApp } = await import('../../src/app.js');
  service = await import('../../src/modules/whatsapp/whatsapp.service.js');
  queue = await import('../../src/jobs/queues.js');
  app = buildApp();
  await readyTestApp(app);
  const login = (body: object) => request(app.server).post('/api/v1/auth/login').send(body);
  ownerToken = ((await login({ email: owner.email, password: FIXTURE_PASSWORD })).body as { accessToken: string }).accessToken;
  const give = async (companyId: string, loginId: string, fullName: string) => {
    const res = await request(app.server).post(`/api/v1/practice/portal/customers/${companyId}/logins`).set('Authorization', `Bearer ${ownerToken}`).set('X-Scope', `ca_firm:${firmId}`).send({ fullName, loginId });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as CustomerLoginSecret;
  };
  await give(company.alpha, ravi, 'Ravi Shah');
  await give(company.alpha, meena, 'Meena Rao');
  await give(company.beta, meena, 'Meena Rao');
}, 60_000);

beforeEach(async () => {
  brokenFiles = false;
  await queue.whatsappQueue.obliterate({ force: true });
});
afterAll(async () => {
  await queue.whatsappQueue.obliterate({ force: true });
  await app.close();
  await pool.end();
  await db.end();
  await new Promise((done) => standIn.close(done));
  rmSync(TEST_STORAGE, { recursive: true, force: true });
});

describe('the address WhatsApp calls', () => {
  it('answers the first check only with our own word', async () => {
    const check = (token: string) => request(app.server).get('/api/v1/whatsapp/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '12345' });
    const ok = await check('our-own-secret-word');
    expect([ok.status, ok.text, ok.headers['content-type']]).toEqual([200, '12345', 'text/plain; charset=utf-8']);
    expect((await check('guess')).status).toBe(400);
  });

  it('takes nothing that is not signed by WhatsApp, and skips what it does not know', async () => {
    const body = payload(ravi, [image()]);
    const before = (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM whatsapp_messages')).rows[0]!.n;
    expect((await post(body, 'sha256=00')).body.error.reason).toBe('WHATSAPP_SIGNATURE_INVALID');
    expect((await post(body, `sha256=${createHmac('sha256', 'wrong').update(body).digest('hex')}`)).status).toBe(400);
    expect((await request(app.server).post('/api/v1/whatsapp/webhook').set('Content-Type', 'application/json').send(body)).status).toBe(400);
    for (const odd of ['{}', 'not json', '{"entry":[{"changes":[{"field":"messages","value":{"statuses":[{}]}}]}]}', payload(ravi, [image()], 'another-number')]) expect((await post(odd)).status).toBe(200);
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM whatsapp_messages')).rows[0]!.n).toBe(before);
  });
});

describe('sending papers', () => {
  it('puts a photo into the inbox of the right company and says so', async () => {
    const [answer] = await say(ravi, image('Sales bill November 2026'));
    expect(await papers()).toEqual([{ kind: 'sales_bill', period: '2026-11', source: 'whatsapp', note: 'Sales bill November 2026', name: expect.stringMatching(/^WhatsApp .*\.jpg$/) }]);
    expect(answer).toContain('Received 1 paper for Alpha Traders');
    expect(answers[0]!.to).toBe(`91${ravi}`);
    expect(badAuth).toBe(0);

    const inbox = await request(app.server).get('/api/v1/practice/portal/uploads').set('Authorization', `Bearer ${ownerToken}`).set('X-Scope', `ca_firm:${firmId}`);
    expect(inbox.body.data[0]).toMatchObject({ source: 'whatsapp', kind: 'sales_bill', uploadedBy: { name: 'Ravi Shah' } });
  });

  it('answers a run of photos once, asks what they are, and sorts them by the reply', async () => {
    const first = await say(ravi, image(), image(), image());
    expect(first).toHaveLength(1);
    expect(first[0]).toMatch(/Received 3 papers[\s\S]*What is it\?[\s\S]*2\. Purchase bills/);
    const [marked] = await say(ravi, text('2'));
    expect(marked).toMatch(/3 papers are now under Purchase bills/);
    await say(ravi, text('October'));
    const three = (await papers()).filter((p) => p.kind === 'purchase_bill');
    expect(three).toHaveLength(3);
    expect(new Set(three.map((p) => p.period.slice(5)))).toEqual(new Set(['10']));
    // The next photos are a new run: the answer after them leaves the first three alone.
    await say(ravi, image());
    await say(ravi, text('bank statement'));
    const all = await papers();
    expect(all.filter((p) => p.kind === 'purchase_bill')).toHaveLength(3);
    expect(all.filter((p) => p.kind === 'bank_statement')).toHaveLength(1);
  });

  it('never saves the same message or the same file twice', async () => {
    const before = (await papers()).length;
    const file = photo();
    const body = payload(ravi, [image('sales', file)]);
    for (let i = 0; i < 2; i += 1) expect((await post(body)).status).toBe(200);
    expect(await service.pending(pool)).toHaveLength(1);
    const [id] = await service.pending(pool);
    const both = await Promise.all([service.handleMessage(pool, id!), service.handleMessage(pool, id!)].map((p) => p.catch(() => null)));
    expect(both.filter(Boolean).length).toBeGreaterThan(0);
    expect((await papers()).length).toBe(before + 1);
    const [answer] = await say(ravi, image('sales', file));
    expect(answer).toContain('sent before');
    expect((await papers()).length).toBe(before + 1);
  });

  it('says what it cannot take', async () => {
    const before = (await papers()).length;
    expect((await say(ravi, { type: 'audio', audio: { id: 'x' } }))[0]).toContain('cannot be used');
    expect((await say(ravi, image(undefined, photo(Buffer.from('MZ not a photo'), 'image/jpeg'))))[0]).toContain('cannot be used');
    expect((await say(ravi, text('Good morning sir, please tell me when you will be in the office today')))[0]).toContain('not read by a person');
    expect((await papers()).length).toBe(before);
  });

  it('tries again when a file cannot be fetched, and tells the sender when it gives up', async () => {
    brokenFiles = true;
    answers.length = 0;
    await post(payload(ravi, [image()]));
    const [id] = await service.pending(pool);
    await expect(service.handleMessage(pool, id!)).rejects.toThrow('WhatsApp answered 500');
    expect(await service.pending(pool)).toEqual([id]);
    const userId = await service.giveUp(pool, id!);
    await service.answer(pool, userId!);
    expect(answers[0]!.text).toContain('could not be received');
    expect(await service.pending(pool)).toEqual([]);
  });

  it('keeps nothing of somebody it does not know', async () => {
    const stranger = mobile();
    const [answer] = await say(stranger, image('my private photo'));
    expect(answer).toMatch(/not known here[\s\S]*[ऀ-ॿ]/); // English and Hindi
    const [row] = (await db.query(`SELECT state, from_mobile, body, user_id, company_id FROM whatsapp_messages ORDER BY created_at DESC LIMIT 1`)).rows;
    expect(row).toEqual({ state: 'ignored', from_mobile: null, body: null, user_id: null, company_id: null });
  });
});

describe('a person with two companies', () => {
  it('is asked which one, and the photos wait for the answer', async () => {
    const [question] = await say(meena, image('sales'), image());
    expect(question).toMatch(/Which company[\s\S]*1\. Alpha Traders\n2\. Beta Stores/);
    expect(await papers(company.beta)).toEqual([]);
    const [saved] = await say(meena, text('2'));
    expect(saved).toContain('Received 2 papers for Beta Stores');
    // Both are saved in one go, so either can come first.
    const kinds = (await papers(company.beta)).map((p) => [p.kind, p.note]);
    expect(kinds).toHaveLength(2);
    expect(kinds).toEqual(expect.arrayContaining([['sales_bill', 'sales'], ['other', null]]));
    // The choice holds for the next photos, until it is changed.
    await say(meena, image('kharcha'));
    expect(await papers(company.beta)).toHaveLength(3);
    expect((await say(meena, text('change')))[0]).toContain('Which company');
    expect((await say(meena, text('1')))[0]).toContain('Alpha Traders');
    const before = (await papers()).length;
    await say(meena, image('sales'));
    expect((await papers()).length).toBe(before + 1);
  });

  it('cannot send any more once the login is turned off', async () => {
    await db.query("UPDATE users SET status = 'disabled' WHERE email LIKE $1", [`%${meena}%`]);
    const before = (await papers()).length;
    expect((await say(meena, image()))[0]).toContain('not known here');
    expect((await papers()).length).toBe(before);
  });
});

describe('in the app and in the background', () => {
  it('shows the number to write to', async () => {
    const res = await request(app.server).get('/api/v1/practice/portal/whatsapp').set('Authorization', `Bearer ${ownerToken}`).set('X-Scope', `ca_firm:${firmId}`);
    expect(res.body).toEqual({ number: '919876543210', from: null });
  });

  it('runs through the real queue: the message is saved and one answer waits for the end of the run', async () => {
    const { startWhatsAppWorker } = await import('../../src/jobs/workers/whatsapp.worker.js');
    const before = (await papers()).length;
    const worker = startWhatsAppWorker()!;
    try {
      await post(payload(ravi, [image('sales'), image('sales')]));
      await expect.poll(async () => (await papers()).length, { timeout: 10_000 }).toBe(before + 2);
      await expect.poll(() => queue.whatsappQueue.getDelayedCount(), { timeout: 5_000 }).toBe(1);
    } finally {
      await worker.close();
    }
  }, 20_000);
});
