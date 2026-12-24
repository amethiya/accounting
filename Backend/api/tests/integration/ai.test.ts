import type { AiBankLines, AiBill, AiBooksCheck } from '@books/shared';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import './helpers/files-env.js';
import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import type * as Runs from '../../src/modules/ai/ai.runs.service.js';
import type * as Statement from '../../src/modules/ai/ai.statement.js';

/** AI help from end to end, with a small server standing in for the AI company. It keeps what it is asked and answers what the test says. */
interface Asked {
  url: string;
  headers: IncomingHttpHeaders;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each company's own shape, asserted field by field
  body: any;
}
const asked: Asked[] = [];
let say: (a: Asked) => { status?: number; body: unknown };
/** An answer the way Claude gives it. */
const claude = (json: unknown, over: object = {}) => ({ body: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(json) }], usage: { input_tokens: 1000, output_tokens: 500 }, ...over } });
const answers = (json: unknown) => (say = () => claude(json));
const textOf = (a: Asked | undefined): string => JSON.stringify(a?.body ?? '');

let standIn: Server;
let h: Harness;
let c: TestCompany;
let pool: Pool;
let runs: typeof Runs;
let statement: typeof Statement;
const KEY = 'sk-test-0123456789';

const run = async (id: string) => (await c.ok(c.get(`/ai/runs/${id}`))) as { id: string; state: string; problem: string | null; result: never; decided: string | null };
/** Asks, then answers the way the background job does. */
async function ask(path: string, body: object, last = true) {
  const { id } = await c.ok(c.post(path, body));
  await runs.answer(pool, id, last);
  return run(id);
}
async function paper(kind: string, name = 'bill.jpg', content = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(300)])): Promise<string> {
  return (await c.ok(c.upload('/portal/uploads', { kind, period: '2026-11' }, [{ name, content }]))).files[0].id;
}
const settings = async () => (await h.platform.get('/admin/ai/settings')).body;
async function save(over: object) {
  const { version, provider, baseUrl, small, reading, rupeesPerDollar, monthlyLimit, companyLimit } = await settings();
  return h.platform.put('/admin/ai/settings', { version, provider, baseUrl, small, reading, rupeesPerDollar, monthlyLimit, companyLimit, ...over });
}
async function switchOn(): Promise<void> {
  answers({ sum: 5 });
  await c.ok(h.platform.put('/admin/ai/key', { key: KEY }));
  expect((await c.ok(h.platform.post('/admin/ai/test'))).problem).toBeNull();
  await c.ok(h.platform.put('/admin/ai/switch', { on: true }));
}

beforeAll(async () => {
  standIn = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (b: Buffer) => parts.push(b));
    req.on('end', () => {
      const a = { url: req.url ?? '', headers: req.headers, body: JSON.parse(Buffer.concat(parts).toString()) as unknown };
      asked.push(a);
      const { status = 200, body } = say(a);
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => standIn.listen(0, '127.0.0.1', resolve));
  process.env['AI_API_URL'] = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`;
  h = await startHarness();
  c = await h.company([]);
  ({ pool } = await import('../../src/db/client.js'));
  runs = await import('../../src/modules/ai/ai.runs.service.js');
  statement = await import('../../src/modules/ai/ai.statement.js');
  await c.sql(`UPDATE ai_settings SET is_on = false, provider = 'claude', base_url = NULL, key_encrypted = NULL, key_ending = NULL, tested_at = NULL, test_ok = NULL, monthly_limit = 100000, company_limit = 100000`);
}, 60_000);
afterAll(async () => {
  await c.sql(`UPDATE ai_settings SET is_on = false, key_encrypted = NULL, key_ending = NULL`);
  await h.close();
  standIn.close();
});
beforeEach(() => {
  asked.length = 0;
  answers({});
});

describe('switching it on', () => {
  it('is off until a key was entered and a try worked', async () => {
    expect((await c.ok(c.get('/ai/status'))).on).toBe(false);
    expect((await c.post('/ai/sale-words', { words: 'five chairs' })).body.error.reason).toBe('AI_NOT_AGREED');
    expect((await h.platform.put('/admin/ai/switch', { on: true })).body.error.reason).toBe('AI_KEY_NOT_READY');
    await c.ok(h.platform.put('/admin/ai/key', { key: KEY }));
    say = () => ({ status: 401, body: { error: { type: 'authentication_error', message: `bad key ${KEY}` } } });
    expect(await c.ok(h.platform.post('/admin/ai/test'))).toMatchObject({ ok: false, problem: 'key' });
    expect((await h.platform.put('/admin/ai/switch', { on: true })).body.error.reason).toBe('AI_KEY_NOT_READY');
    await switchOn();
    expect(asked.at(-1)!.headers['x-api-key']).toBe(KEY);
    expect((await c.ok(c.get('/ai/status'))).on).toBe(true);
  });

  it('never gives the key back, and stores it unreadable', async () => {
    const view = await settings();
    expect(view.keyEnding).toBe(KEY.slice(-4));
    expect(JSON.stringify(view)).not.toContain(KEY);
    const [row] = await c.sql<{ all: string }>(`SELECT row_to_json(s)::text AS all FROM ai_settings s`);
    expect(row!.all).not.toContain(KEY);
    const [log] = await c.sql<{ n: string }>(`SELECT count(*)::text AS n FROM audit_log WHERE action LIKE 'ai.%' AND summary::text LIKE $1`, [`%${KEY.slice(0, 10)}%`]);
    expect(log!.n).toBe('0');
  });

  it('forgets the key when the company or address changes, so it is never sent elsewhere', async () => {
    const other = await c.ok(save({ provider: 'other', baseUrl: 'https://ai.example.com/v1' }));
    expect(other).toMatchObject({ on: false, keyEnding: null, tested: null });
    expect((await save({ provider: 'other', baseUrl: null })).status).toBe(400);
    expect((await save({ provider: 'other', baseUrl: 'http://ai.example.com' })).status).toBe(400);
    await c.ok(save({ provider: 'claude', baseUrl: null }));
    await switchOn();
  });

  it('is only for the platform', async () => {
    expect((await c.get('/admin/ai/settings')).status).toBe(403);
    expect((await c.post('/admin/ai/improve-note')).status).toBe(403);
  });
});

describe('asking the four kinds of AI company', () => {
  const question = async () => ask('/ai/reminder-text', { tone: 'friendly', language: 'en' });
  const text = { subject: 'Payment', body: 'Dear {customer}, {amount} is due. {company}' };

  it.each([
    ['openai', '/chat/completions', { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(text) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }, 'authorization'],
    ['gemini', '/models/gemini-3.1-flash-lite:generateContent', { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(text) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 5 } }, 'x-goog-api-key'],
    ['bedrock_in', '/messages', claude(text).body, 'x-api-key'],
  ])('%s', async (provider, url, body, header) => {
    const model = provider === 'gemini' ? 'gemini-3.1-flash-lite' : 'some-model';
    const m = { name: model, priceIn: '1', priceOut: '2' };
    await c.ok(save({ provider, small: m, reading: m }));
    await c.ok(h.platform.put('/admin/ai/key', { key: KEY }));
    await c.sql(`UPDATE ai_settings SET is_on = true`);
    say = () => ({ body });
    expect(await question()).toMatchObject({ state: 'done', result: text });
    expect(asked[0]!.url).toBe(url);
    expect(asked[0]!.headers[header]).toContain(KEY);
    expect(textOf(asked[0])).toContain('additionalProperties');
  });

  it('back to Claude', async () => {
    const m = { name: 'claude-haiku-5-5', priceIn: '0.10', priceOut: '0.50' };
    await c.ok(save({ provider: 'claude', small: m, reading: { name: 'claude-sonnet-5-6', priceIn: '2', priceOut: '10' } }));
    await switchOn();
  });
});

describe('when the AI company does not help', () => {
  const body = { tone: 'firm', language: 'hi' };
  it.each([
    [401, {}, 'key'],
    [404, {}, 'model'],
    [400, { error: { message: 'Your credit balance is too low' } }, 'credit'],
    [413, {}, 'too_large'],
  ])('%s says why, once', async (status, answer, problem) => {
    say = () => ({ status, body: answer });
    expect(await ask('/ai/reminder-text', body, false)).toMatchObject({ state: 'failed', problem });
    expect(asked).toHaveLength(1);
  });
  it('tries again when it is busy, and gives up at the last try', async () => {
    say = () => ({ status: 529, body: {} });
    const { id } = await c.ok(c.post('/ai/reminder-text', body));
    await expect(runs.answer(pool, id, false)).rejects.toThrow();
    expect((await run(id)).state).toBe('waiting');
    await runs.answer(pool, id, true);
    expect(await run(id)).toMatchObject({ state: 'failed', problem: 'busy' });
  });
  it('counts the cost of an answer it could not use', async () => {
    say = () => claude({ wrong: 'shape' });
    const r = await ask('/ai/reminder-text', body);
    expect(r).toMatchObject({ state: 'failed', problem: 'unreadable' });
    // 1,000 in at $0.10 and 500 out at $0.50 a million, 92 rupees a dollar.
    expect(await c.sql(`SELECT cost::text FROM ai_runs WHERE id = $1`, [r.id])).toEqual([{ cost: '0.0322' }]);
    say = () => claude({}, { stop_reason: 'refusal', content: [] });
    expect((await ask('/ai/reminder-text', body)).problem).toBe('declined');
  });
  it('stops at the limits', async () => {
    await c.ok(save({ companyLimit: '0' }));
    expect((await c.post('/ai/reminder-text', body)).body.error.reason).toBe('AI_LIMIT_REACHED');
    await c.ok(save({ companyLimit: '100000', monthlyLimit: '0.01' }));
    expect((await c.post('/ai/reminder-text', body)).body.error.reason).toBe('AI_LIMIT_REACHED');
    await c.ok(save({ monthlyLimit: '100000' }));
  });
});

describe("a customer's yes", () => {
  it('is needed before anything of the customer is sent, and can be taken back', async () => {
    expect((await c.post('/ai/business-note', {})).body.error.reason).toBe('AI_NOT_AGREED');
    expect((await c.put('/ai/agreement', { agreed: true, written: false })).body.error.reason).toBe('AI_WRITTEN_NEEDED');
    const status = await c.ok(c.put('/ai/agreement', { agreed: true, written: true }));
    expect(status.company).toMatchObject({ agreed: true, by: 'firm', needsWritten: true, canChange: true });

    const { id } = await c.ok(c.post('/ai/sale-words', { words: 'five chairs to Ramesh' }));
    await c.ok(c.put('/ai/agreement', { agreed: false }));
    await runs.answer(pool, id, true);
    expect(await run(id)).toMatchObject({ state: 'failed', problem: 'not_agreed' });
    expect(asked).toHaveLength(0);
    await c.ok(c.put('/ai/agreement', { agreed: true, written: true }));
  });
});

describe('bills', () => {
  let supplier: string;
  let item: string;
  const read = {
    isBill: true, hardToRead: false, partyName: 'SHARMA TRADERS', partyGstin: '', number: 'ST/101', date: '2026-11-05', total: '4484.00', pricesIncludeTax: false,
    lines: [{ name: 'Cement bag', hsnCode: '2523', quantity: '10', rate: '380', gstPercent: '18' }],
  };
  beforeAll(async () => {
    supplier = (await c.ok(c.post('/masters/parties', { name: 'Sharma Traders Pvt Ltd', partyType: 'supplier', stateCode: '27' }))).id;
    await c.ok(c.post('/masters/parties', { name: 'Secret Customer', partyType: 'customer', stateCode: '27' }));
    item = await c.item('Cement Bag');
  });

  it('are read, matched on our side, and posted nowhere', async () => {
    answers(read);
    const uploadId = await paper('purchase_bill');
    const r = await ask('/ai/bill-read', { uploadId });
    expect(r.state).toBe('done');
    const bill = r.result as AiBill;
    expect(bill).toMatchObject({ as: 'purchase', party: { id: supplier }, number: 'ST/101', date: '2026-11-05', total: '4484', check: [], lines: [{ item: { id: item }, quantity: '10', rate: '380', gstPercent: '18' }] });
    expect(bill.lines[0]!.taxRateId).not.toBeNull();
    // The picture is sent; the list of customers and suppliers is not.
    expect(asked[0]!.body.messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg' } });
    expect(textOf(asked[0])).not.toMatch(/Sharma|Secret Customer/);
    expect(await c.sql(`SELECT id FROM vouchers WHERE company_id = $1`, [c.id])).toEqual([]);
    // Asked again, the same answer comes back and nothing is paid.
    expect((await c.ok(c.post('/ai/bill-read', { uploadId }))).id).toBe(r.id);
    expect(asked).toHaveLength(1);
    expect((await c.ok(c.post(`/ai/runs/${r.id}/decision`, { decision: 'accepted' }))).decided).toBe('accepted');
  });

  it('say what to look at twice', async () => {
    answers({ ...read, partyName: 'Unknown Store', number: '', date: '2027-01-01', total: '9999', hardToRead: true });
    const bill = (await ask('/ai/bill-read', { uploadId: await paper('expense') })).result as AiBill;
    expect(bill.party).toBeNull();
    expect(bill.check).toEqual(['party', 'number', 'date', 'total', 'hard_to_read']);
  });

  it('from a sentence, and nothing from a sentence without a sale', async () => {
    answers({ ...read, partyName: 'Secret customer', number: '', date: '', total: '' });
    expect((await ask('/ai/sale-words', { words: '10 cement bags to Secret Customer at 380' })).result).toMatchObject({ as: 'sale', party: { name: 'Secret Customer' }, check: [] });
    answers({ ...read, isBill: false });
    expect((await ask('/ai/sale-words', { words: 'what is the weather' })).problem).toBe('nothing');
  });

  it('a photo is checked, and a spreadsheet is not sent at all', async () => {
    answers({ readable: false, problem: 'blurred' });
    expect((await ask('/ai/photo-check', { uploadId: await paper('sales_bill') })).result).toEqual({ ok: false, problem: 'blurred' });
    asked.length = 0;
    expect((await ask('/ai/photo-check', { uploadId: await paper('sales_bill', 'list.csv', Buffer.from(`a,b\n${randomUUID()},2\n`)) })).problem).toBe('unreadable');
    expect(asked).toHaveLength(0);
    expect((await c.post('/ai/photo-check', { uploadId: randomUUID() })).status).toBe(404);
  });
});

describe('bank lines', () => {
  it('get suggestions, and only the ticked ones are placed', async () => {
    const bank = (await c.ok(c.post('/masters/bank-accounts', { name: 'HDFC', accountHolder: 'T', accountNumber: '50100012345678', ifsc: 'HDFC0001234', accountType: 'current', bankName: 'HDFC Bank' }))).id;
    const [user] = await c.sql<{ id: string }>(`SELECT id FROM users WHERE lower(email) LIKE 'demo-super-admin@%'`);
    const [up] = await c.sql<{ id: string }>(
      `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, uploaded_by) VALUES ($1, $2, 'k', 's.pdf', 1, $3, 'pdf', 'parsed', $4) RETURNING id`,
      [c.id, bank, randomBytes(32).toString('hex'), user!.id],
    );
    const line = async (seq: number, narration: string, debit: string | null, credit: string | null) =>
      c.sql(
        `INSERT INTO statement_txns (company_id, upload_id, bank_account_id, seq, page, txn_date, narration, debit, credit, confidence, channel, side) VALUES ($1, $2, $3, $4, 1, '2026-11-0${seq}', $5, $6, $7, 0.95, 'upi', $8)`,
        [c.id, up!.id, bank, seq, narration, debit, credit, debit ? 'purchase' : 'sales'],
      );
    await line(1, 'UPI SHARMA TRADERS', '500.00', null);
    await line(2, 'SMS CHARGES', '20.00', null);
    await line(3, 'UNKNOWN', null, '70.00');
    say = (a) => {
      const list = a.body.messages[0].content[0].text as string;
      const code = (name: string) => new RegExp(`(C\\d+) ${name}`).exec(list)?.[1] ?? '';
      return claude({ lines: [{ line: 1, choice: code('Sharma Traders'), sure: true }, { line: 2, choice: code('Bank Charges'), sure: true }, { line: 3, choice: 'C9999', sure: true }] });
    };
    const r = await ask('/ai/bank-lines', {});
    const lines = (r.result as AiBankLines).lines;
    expect(lines.map((l) => [l.to?.kind ?? null, l.sure])).toEqual([['party', true], ['ledger', true], [null, false]]);
    expect(await c.ok(c.post(`/ai/runs/${r.id}/apply-bank-lines`, { txnIds: [lines[0]!.txnId, lines[2]!.txnId] }))).toEqual({ placed: 1 });
    const placed = async () => (await c.ok(c.get('/statement/txns?assignment=assigned'))).data.map((t: { assignedParty: { name: string } }) => t.assignedParty.name);
    expect(await placed()).toEqual(['Sharma Traders Pvt Ltd']);
    // The rest of the same answer still works, and what is placed already is left alone.
    expect(await c.ok(c.post(`/ai/runs/${r.id}/apply-bank-lines`, { txnIds: lines.map((l) => l.txnId) }))).toEqual({ placed: 1 });
    expect(await placed()).toHaveLength(2);
    expect(await c.sql(`SELECT id FROM vouchers WHERE company_id = $1`, [c.id])).toEqual([]);
  });
});

describe('the books', () => {
  it('are looked over; a finding about an entry that does not exist is dropped', async () => {
    const [category] = await c.sql<{ id: string }>(`SELECT id FROM expense_categories WHERE company_id = $1 AND status = 'active' LIMIT 1`, [c.id]);
    await c.ok(
      c.post('/expenses', { date: '2026-11-10', paymentMode: 'paid', paidFromLedgerId: await c.ledgerId('Cash'), vendorName: 'City Power', vendorBillNumber: 'EB-9', lines: [{ categoryId: category!.id, amount: '500.00' }], post: true, confirmed: true }),
    );
    say = () => claude({ findings: [{ kind: 'odd_amount', text: 'E1 looks high.', entries: ['E1'] }, { kind: 'same_bill_twice', text: 'Ghost', entries: ['P77'] }, { kind: 'missing', text: 'No rent this month.', entries: [] }] });
    const check = (await ask('/ai/books-check', { month: '2026-11' })).result as AiBooksCheck;
    expect(check).toMatchObject({ from: '2026-11-01', to: '2026-11-30', looked: 1, cut: false });
    expect(check.findings).toMatchObject([{ kind: 'odd_amount', text: 'EB-9 looks high.', entries: [{ kind: 'expense', party: 'City Power', total: '500.00' }] }, { kind: 'missing', entries: [] }]);
    expect(textOf(asked[0])).toContain('City Power');
  });
});

describe('a question about the customers', () => {
  const filter = { understood: true, papersMonth: '', papersKind: 'any', papersSent: false, match: 'all', conditions: [], name: '', sortBy: 'name', most: false, limit: 0 };
  it('becomes a filter that runs here, over the customers of the asker', async () => {
    const firm = await h.asFirm('ca-owner');
    const put = async (over: object) => {
      answers({ ...filter, ...over });
      const { id } = await c.ok(firm.post('/ai/client-question', { question: 'Who has not sent December bills?' }));
      await runs.answer(pool, id, true);
      return firm.get(`/ai/client-answers/${id}`);
    };
    const all = (await c.ok(firm.get('/practice/clients/summary'))).clients as number;
    const none = (await put({ papersMonth: '2020-01' })).body;
    expect(none.total).toBe(all);
    expect(none.rows[0].values).toEqual([{ field: 'papers', value: '0' }]);
    expect(textOf(asked[0])).not.toContain(none.rows[0].company.name);
    expect((await put({ papersMonth: '2020-01', papersSent: true })).body.total).toBe(0);
    expect((await put({ conditions: [{ field: 'staff', is: 'at_least', value: '0' }], limit: 1 })).body.rows).toHaveLength(Math.min(1, all));
    // A condition nobody can check never turns into "every customer".
    expect((await put({ conditions: [{ field: 'health', is: 'equals', value: 'rich' }] })).body).toMatchObject({ total: 0, filter: { understood: false } });
  });
});

describe('words', () => {
  it('a reminder keeps the places for the names and the amount, and nothing else', async () => {
    answers({ subject: 'Hi {customer}', body: 'Pay {amount} to {bank}. {company}' });
    expect((await ask('/ai/reminder-text', { tone: 'final', language: 'gu' })).problem).toBe('unreadable');
  });
  it('a note takes its figures from the books, never from the AI', async () => {
    answers({ sentences: ['Your expenses were {expenses}.', 'Sales went up by 40%.'] });
    expect((await ask('/ai/business-note', { language: 'en' })).result).toMatchObject({ from: '2026-11-01', lines: ['Your expenses were ₹500.00.'] });
    const empty = await h.company([]);
    await c.ok(empty.put('/ai/agreement', { agreed: true, written: true }));
    const { id } = await c.ok(empty.post('/ai/business-note', {}));
    await runs.answer(pool, id, true);
    expect((await c.ok(empty.get(`/ai/runs/${id}`))).problem).toBe('nothing');
  });
  it('the platform gets its note from counts only', async () => {
    await c.sql(`INSERT INTO usage_daily (day, user_id, area, audience, opens, changes) SELECT current_date, id, 'sales', 'accountant', 1, 3 FROM users LIMIT 1 ON CONFLICT DO NOTHING`);
    answers({ points: [{ area: 'sales', what: 'Make bills faster', why: 'Most used.' }, { area: 'general', what: 'Ask people', why: 'Unknown.' }] });
    const { id } = (await h.platform.post('/admin/ai/improve-note')).body;
    await runs.answer(pool, id, true);
    const got = (await h.platform.get(`/ai/runs/${id}`)).body;
    expect(got.result.points).toMatchObject([{ area: 'sales' }, { area: null }]);
    expect((await c.get(`/ai/runs/${id}`)).status).toBe(404);
  });
});

describe('a scanned statement', () => {
  it('is read only where the customer agreed', async () => {
    const { resolveStorageKey } = await import('../../src/lib/file-storage.js');
    const { mkdir, writeFile } = await import('node:fs/promises');
    const { dirname } = await import('node:path');
    const file = resolveStorageKey('scan/a.pdf');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, '%PDF-1.4 scan');
    const [user] = await c.sql<{ id: string }>(`SELECT id FROM users WHERE lower(email) LIKE 'demo-super-admin@%'`);
    const job = { companyId: c.id, uploadId: randomUUID(), userId: user!.id, fileKey: 'scan/a.pdf' };
    answers({ isStatement: true, accountNumber: '', openingBalance: '100', closingBalance: '50', rows: [{ date: '2026-11-01', narration: 'ATM', reference: '', paidOut: '50', cameIn: '', balance: '50', channel: 'cash', name: '', upiId: '', page: 1 }] });
    expect(await statement.readScannedStatement(pool, job)).toMatchObject({ rows: [{ debit: '50.00' }], meta: { parserUsed: 'ai' } });
    expect(asked[0]!.body.messages[0].content[0]).toMatchObject({ type: 'document', source: { media_type: 'application/pdf' } });
    const other = await h.company([]);
    expect(await statement.readScannedStatement(pool, { ...job, companyId: other.id })).toBeNull();
    expect(asked).toHaveLength(1);
  });
});

it('shows the platform what it cost, by feature and customer', async () => {
  const usage = (await h.platform.get('/admin/ai/usage')).body;
  const bills = usage.features.find((f: { feature: string }) => f.feature === 'bill_read');
  expect(bills.asked).toBeGreaterThanOrEqual(2);
  expect(bills.accepted).toBeGreaterThanOrEqual(1);
  expect(Number(usage.spent)).toBeGreaterThan(0);
  expect(usage.companies.some((x: { id: string }) => x.id === c.id)).toBe(true);
});
