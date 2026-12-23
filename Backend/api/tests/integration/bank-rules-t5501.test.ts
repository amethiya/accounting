import type { ExtractStatementResponse, StatementTxnResponse } from '@books/shared';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';
import type { ParseStatementJobData } from '../../src/modules/statement/statement.types.js';

/**
 * T-5501 - bank rules, end to end: remember a choice once, and the next statement fills itself in. The document reader is
 * replaced with ready rows; everything after it is the real pipeline.
 */
let rows: ExtractStatementResponse['rows'] = [];
vi.mock('../../src/lib/parser-client.js', async (original) => ({
  ...(await original<object>()),
  extractStatement: () =>
    Promise.resolve({
      rows,
      meta: { bankDetected: null, pageCount: 1, parserUsed: 'test', warnings: [], openingBalance: null, closingBalance: null, periodFrom: null, periodTo: null, accountNumber: null, appliedMapping: null },
    }),
}));

let h: Harness;
let c: TestCompany;
let bank: string;
let rent: string;
let userId: string;

/** Reads one statement whose lines are [narration, money out, money in]. Returns the upload's id. */
async function statement(lines: Array<[string, string | null, string | null]>, date = '2026-06-05', company = c, bankId = bank): Promise<string> {
  rows = lines.map(([narration, debit, credit], i) => ({
    date, narration, reference: null, debit, credit, balance: null, confidence: 0.99, page: 1, channel: 'upi', counterpartyName: null, counterpartyVpa: null, sourceRow: i + 1,
  })) as ExtractStatementResponse['rows'];
  const [upload] = await company.sql<{ id: string }>(
    `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, uploaded_by)
     VALUES ($1, $2, 'test/key.pdf', 'june.pdf', 10, $3, 'pdf', 'queued', $4) RETURNING id`,
    [company.id, bankId, randomUUID().replaceAll('-', '').repeat(2), userId],
  );
  const { processUpload } = await import('../../src/modules/statement/statement.ingest.service.js');
  const data: ParseStatementJobData = { uploadId: upload!.id, companyId: company.id, uploadedBy: userId, fileKey: 'test/key.pdf', fileType: 'pdf', bankHint: null };
  await processUpload({ data, id: 'test', attemptsMade: 0, opts: { attempts: 1 } } as unknown as Job<ParseStatementJobData>);
  return upload!.id;
}
const linesOf = async (uploadId: string, extra = ''): Promise<StatementTxnResponse[]> => (await c.ok(c.get(`/statement/txns?uploadId=${uploadId}&assignment=all&pageSize=100${extra}`))).data;
const rules = async () => (await c.ok(c.get('/statement/rules'))).items as Array<{ id: string; matchText: string; status: string; filledCount: number; goesTo: { kind: string; id: string; name: string } | null }>;
const rule = (matchText: string, over: object = {}) => ({ matchText, target: { kind: 'ledger', id: rent }, ...over });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  userId = (await c.sql<{ id: string }>(`SELECT id FROM users WHERE email = 'demo-super-admin@demo.booksERP.test' OR lower(email) LIKE 'demo-super-admin@%' LIMIT 1`))[0]!.id;
  const groups = await c.sql<{ id: string }>(`SELECT id FROM ledger_groups WHERE company_id = $1 AND system_key = 'indirect_expenses'`, [c.id]);
  rent = (await c.ok(c.post('/masters/ledgers', { name: 'Shop Rent', groupId: groups[0]!.id }))).id;
  bank = (await c.ok(c.post('/masters/bank-accounts', { name: 'HDFC Current', accountHolder: 'Test Traders', accountNumber: '50100012345678', ifsc: 'HDFC0001234', accountType: 'current', bankName: 'HDFC Bank' }))).id;
}, 60_000);
afterAll(() => h.close());

describe('remembering a choice', () => {
  it('fills next month in by itself, and posts nothing', async () => {
    const june = await statement([['UPI/DR/1111/RAMESH/YESB', '12000.00', null], ['NEFT CR ACME TRADERS', null, '900.00']]);
    const [first, second] = await linesOf(june);
    expect(first!.assignedParty).toBeNull();
    const party = (await c.ok(c.post('/statement/parties', { name: 'Ramesh Landlord' }))).id;
    await c.ok(
      c.post('/statement/txns/assign', {
        selection: { mode: 'ids', ids: [first!.id] }, partyId: party, link: { mode: 'ledger', ledgerId: rent }, remember: { matchText: 'UPI RAMESH', direction: 'debit' },
      }),
    );
    expect((await linesOf(june)).find((l) => l.id === second!.id)!.assignedParty).toBeNull();

    const july = await linesOf(await statement([['UPI/DR/2222/RAMESH/YESB', '12000.00', null], ['UPI/CR/3333/RAMESH/YESB', null, '500.00'], ['ATM WDL 44', '2000.00', null]], '2026-07-05'));
    expect(july[0]).toMatchObject({ assignedParty: { name: 'Ramesh Landlord' }, filledByRule: { matchText: 'UPI RAMESH' }, voucher: null });
    // Money in is not rent, and an unknown line waits for a person.
    expect(july.slice(1).map((l) => l.assignedParty)).toEqual([null, null]);
    expect(await rules()).toMatchObject([{ matchText: 'UPI RAMESH', filledCount: 1, goesTo: { kind: 'ledger', name: 'Shop Rent' } }]);
    expect(await c.sql(`SELECT id FROM vouchers WHERE company_id = $1`, [c.id])).toEqual([]);
  });

  it('keeps one rule when the same choice is made again, and refuses one that points elsewhere', async () => {
    const [a, b] = await linesOf(await statement([['UPI RAMESH AGAIN', null, '10.00'], ['UPI RAMESH ONCE MORE', null, '20.00']], '2026-07-06'));
    const landlord = (await c.ok(c.get('/statement/parties?search=Ramesh%20Landlord'))).data[0].id;
    const remember = { matchText: 'ramesh upi', direction: 'debit' };
    const assign = (id: string, partyId: string, link?: object) => c.post('/statement/txns/assign', { selection: { mode: 'ids', ids: [id] }, partyId, remember, ...(link ? { link } : {}) });
    await c.ok(assign(a!.id, landlord));
    expect(await rules()).toHaveLength(1);
    const other = (await c.ok(c.post('/statement/parties', { name: 'Someone Else' }))).id;
    const refused = await assign(b!.id, other, { mode: 'ledger', ledgerId: rent });
    expect(refused).toMatchObject({ status: 409, body: { error: { reason: 'STATEMENT_RULE_EXISTS' } } });
    // All or nothing: the line was not added either.
    expect((await linesOf(b!.uploadId)).find((l) => l.id === b!.id)!.assignedParty).toBeNull();
  });
});

describe('the rules page', () => {
  it('shows what a rule would catch, then fills those lines when asked', async () => {
    const upload = await statement([['POS SWIGGY 1', '300.00', null], ['POS SWIGGY 2', '4500.00', null], ['POS ZOMATO', '200.00', null]], '2026-08-01');
    const preview = await c.ok(c.post('/statement/rules/preview', { matchText: 'swiggy', amountMax: '1000.00' }));
    expect(preview).toMatchObject({ count: 1, samples: [{ narration: 'POS SWIGGY 1' }] });
    const saved = await c.ok(c.post('/statement/rules', rule('swiggy', { amountMax: '1000.00', applyNow: true })));
    expect(saved.filled).toBe(1);
    const filled = await linesOf(upload, '&filledBy=rule');
    expect(filled.map((l) => l.narration)).toEqual(['POS SWIGGY 1']);
    expect(filled[0]!.assignedParty!.name).toBe('Shop Rent');
    expect((await c.post('/statement/rules', rule('SWIGGY', { amountMax: '1000' }))).body.error.reason).toBe('STATEMENT_RULE_EXISTS');
  });

  it('leaves a line for a person when two equal rules disagree', async () => {
    const customer = (await c.ok(c.post('/masters/parties', { name: 'Uber India', partyType: 'supplier', stateCode: '27' }))).id;
    await c.ok(c.post('/statement/rules', rule('UBER')));
    await c.ok(c.post('/statement/rules', { matchText: 'TRIP', target: { kind: 'party', id: customer } }));
    const lines = await linesOf(await statement([['UBER TRIP', '99.00', null], ['TRIP ONLY', '50.00', null]], '2026-08-02'));
    expect(lines.map((l) => l.assignedParty?.name ?? null)).toEqual([null, 'Uber India']);
  });

  it('does nothing while paused, and fills waiting lines once switched on', async () => {
    const { rule: made } = await c.ok(c.post('/statement/rules', rule('BROADBAND')));
    expect(await c.ok(c.patch(`/statement/rules/${made.id}`, { status: 'paused' }))).toMatchObject({ status: 'paused' });
    const upload = await statement([['ACT BROADBAND', '999.00', null]], '2026-08-03');
    expect((await linesOf(upload))[0]!.assignedParty).toBeNull();
    await c.ok(c.patch(`/statement/rules/${made.id}`, { status: 'active' }));
    expect((await c.ok(c.post('/statement/rules/apply'))).filled).toBe(1);
    expect((await linesOf(upload))[0]!.filledByRule).toMatchObject({ id: made.id });
  });

  it('changes and deletes a rule without touching lines it already filled', async () => {
    const { rule: made } = await c.ok(c.post('/statement/rules', rule('ELECTRICITY')));
    const upload = await statement([['MSEB ELECTRICITY', '700.00', null]], '2026-08-04');
    const changed = await c.ok(c.put(`/statement/rules/${made.id}`, rule('MSEB ELECTRICITY', { direction: 'debit' })));
    expect(changed.rule).toMatchObject({ matchText: 'MSEB ELECTRICITY', direction: 'debit', filledCount: 1 });
    await c.ok(c.delete(`/statement/rules/${made.id}`));
    expect((await rules()).map((r) => r.id)).not.toContain(made.id);
    expect((await linesOf(upload))[0]!.assignedParty!.name).toBe('Shop Rent');
    expect((await c.delete(`/statement/rules/${made.id}`)).body.error.reason).toBe('STATEMENT_RULE_NOT_FOUND');
  });

  it('needs an account that lines may go to', async () => {
    const party = (await c.ok(c.post('/statement/parties', { name: 'Not linked yet' }))).id;
    expect((await c.post('/statement/rules', { matchText: 'NOTLINKED', target: { kind: 'statement_party', id: party } })).body.error.reason).toBe('STATEMENT_RULE_PARTY_NOT_LINKED');
    expect((await c.post('/statement/rules', { matchText: 'NOTLINKED', target: { kind: 'ledger', id: randomUUID() } })).status).toBe(404);
    expect((await c.post('/statement/rules', rule('TO'))).status).toBe(400);
  });
});

describe('taking it back', () => {
  it('lets a person remove a filled line, and discard a statement that only rules touched', async () => {
    const upload = await statement([['UPI RAMESH AUGUST', '12000.00', null], ['UPI RAMESH EXTRA', '1.00', null]], '2026-08-05');
    const [line] = await linesOf(upload);
    await c.ok(c.post('/statement/txns/unassign', { selection: { mode: 'ids', ids: [line!.id] }, fromPartyId: line!.assignedParty!.id }));
    expect((await linesOf(upload)).find((l) => l.id === line!.id)).toMatchObject({ assignedParty: null, filledByRule: null });
    await c.ok(c.post(`/statement/uploads/${upload}/discard`));
    expect(await c.sql(`SELECT id FROM statement_txns WHERE upload_id = $1 AND assigned_party_id IS NOT NULL`, [upload])).toEqual([]);
  });

  it('moves the rules when two names are merged', async () => {
    const from = (await c.ok(c.post('/statement/parties', { name: 'Old Landlord' }))).id;
    const into = (await c.ok(c.post('/statement/parties', { name: 'New Landlord' }))).id;
    await c.ok(c.put(`/statement/parties/${from}/ledger`, { ledgerId: rent }));
    const { rule: made } = await c.ok(c.post('/statement/rules', { matchText: 'OLDLANDLORD', target: { kind: 'statement_party', id: from } }));
    await c.ok(c.post(`/statement/parties/${from}/merge`, { intoPartyId: into }));
    expect((await rules()).find((r) => r.id === made.id)).toMatchObject({ statementParty: { name: 'New Landlord' }, goesTo: { name: 'Shop Rent' } });
  });
});

describe('access', () => {
  it('never shows or uses another company’s rules', async () => {
    const other = await h.company([]);
    expect((await other.ok(other.get('/statement/rules'))).items).toEqual([]);
    const [mine] = await rules();
    expect((await other.patch(`/statement/rules/${mine!.id}`, { status: 'paused' })).status).toBe(404);
    const theirBank = (await other.ok(other.post('/masters/bank-accounts', { name: 'SBI', accountHolder: 'Other', accountNumber: '30100012345678', ifsc: 'SBIN0001234', accountType: 'current', bankName: 'SBI' }))).id;
    const upload = await statement([['UPI RAMESH', '5.00', null]], '2026-08-06', other, theirBank);
    expect((await other.ok(other.get(`/statement/txns?uploadId=${upload}&assignment=all`))).data[0].assignedParty).toBeNull();
  });

  it('lets an auditor look but not change', async () => {
    const auditor = await h.as('auditor');
    expect((await auditor.get('/statement/rules')).status).toBe(200);
    expect((await auditor.post('/statement/rules', rule('ANYTHING'))).status).toBe(403);
  });
});
