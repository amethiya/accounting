// Side effect first: points the environment at the seeded scratch database.
import './helpers/live-env.js';

import type { NotificationKind, SignOffDetailView, SignOffRow } from '@books/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { startLiveApi, type LiveApi } from './helpers/live-api.js';

/**
 * Sign-off against the seeded books of Demo Company A: the accountant sends the figures, the customer approves, and the
 * approval stands exactly as long as the books give the same figures.
 */
const YEAR = '2025-04-01';
let api: LiveApi;
let A = '';
let firm = '';
let ledgers: string[] = [];
const users: Record<string, string> = {};
const vouchers: string[] = [];

const company = (user: string, method: 'get' | 'post', path: string, body?: object) => api.call(user, A, method, path, body);
const ask = (body: object = {}, user = 'ca-manager') => company(user, 'post', '/sign-offs', { kind: 'year_accounts', period: YEAR, ...body });
async function asked(body: object = {}): Promise<SignOffDetailView> {
  const res = await ask(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as SignOffDetailView;
}
const read = async (id: string, user = 'business-owner') => (await company(user, 'get', `/sign-offs/${id}`)).body as SignOffDetailView;
const approve = (id: string, user = 'business-owner') => company(user, 'post', `/sign-offs/${id}/approve`, { checked: true });

/** A journal straight into the books: 100 rupees more expense in the year. */
async function post(date = '2025-06-15'): Promise<string> {
  const res = await company('ca-manager', 'post', '/accounting/vouchers', {
    type: 'journal', date, narration: 'sign-off test', post: true, acknowledgeWarnings: true,
    lines: [{ ledgerId: ledgers[0], debit: '100.00', credit: '0.00' }, { ledgerId: ledgers[1], debit: '0.00', credit: '100.00' }],
  });
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  const id = (res.body.voucher ?? res.body).id as string;
  vouchers.push(id);
  return id;
}
async function undo(id: string): Promise<void> {
  const view = await company('ca-manager', 'get', `/accounting/vouchers/${id}`);
  const res = await company('ca-manager', 'post', `/accounting/vouchers/${id}/void`, { expectedVersion: view.body.version, reason: 'sign-off test is over' });
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  vouchers.splice(vouchers.indexOf(id), 1);
}
const rowOf = (rows: SignOffRow[], key: string): string | undefined => rows.find((r) => r.key === key)?.amount;

beforeAll(async () => {
  api = await startLiveApi();
  A = await api.companyId('Demo Company A');
  firm = (await api.sql<{ id: string }>('SELECT ca_firm_id AS id FROM companies WHERE id = $1', [A]))[0]!.id;
  for (const u of await api.sql<{ id: string; email: string }>("SELECT id, email FROM users WHERE email LIKE 'demo-%'")) users[u.email.slice(5).split('@')[0]!] = u.id;
  ledgers = (await api.sql<{ id: string }>("SELECT id FROM ledgers WHERE company_id = $1 AND name IN ('Audit Fees', 'Cash') ORDER BY name", [A])).map((l) => l.id);
  expect(ledgers).toHaveLength(2);
}, 60_000);
beforeEach(() => api.sql('DELETE FROM sign_offs WHERE company_id = $1', [A]));
afterAll(async () => {
  if (!api) return;
  for (const id of [...vouchers]) await undo(id);
  await api.sql('DELETE FROM sign_offs WHERE company_id = $1', [A]);
  await api.sql("DELETE FROM notifications WHERE kind LIKE 'sign_off%'");
  await api.close();
});

/** A day the customer can still answer by, whenever the tests run. */
const ANSWER_BY = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);

describe('sending figures for approval', () => {
  it('offers only years and GST periods that have ended, and shows the figures before sending', async () => {
    const { body } = await company('ca-manager', 'get', '/sign-offs/choices');
    expect(body.years[0]).toEqual({ period: YEAR, label: '2025-26' });
    const thisMonth = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);
    expect(body.gstPeriods).toHaveLength(12);
    expect(body.gstPeriods).not.toContain(thisMonth);

    const preview = await company('ca-manager', 'get', `/sign-offs/preview?kind=year_accounts&period=${YEAR}`);
    expect(preview.status).toBe(200);
    const pnl = (await company('ca-manager', 'get', '/reports/profit-and-loss?dateFrom=2025-04-01&dateTo=2026-03-31')).body;
    const sheet = (await company('ca-manager', 'get', '/reports/balance-sheet?asOf=2026-03-31')).body;
    const { highlights, sections } = preview.body.figures as SignOffDetailView['figures'];
    expect(rowOf(highlights, 'profit')).toBe(pnl.netProfit[0]);
    expect(Number(rowOf(highlights, 'income')) - Number(rowOf(highlights, 'costs'))).toBeCloseTo(Number(pnl.netProfit[0]), 2);
    expect(rowOf(highlights, 'owns')).toBe(sheet.totals.assets[0]);
    expect(sections.map((s) => s.key)).toEqual(['income', 'costs', 'owns', 'owes']);
    expect(sections[2]!.rows.at(-1)).toMatchObject({ total: true, amount: sheet.totals.assets[0] });
    // The year still running, and one that does not exist.
    expect((await ask({ period: '2026-04-01' })).reason).toBe('SIGN_OFF_PERIOD_INVALID');
    expect((await ask({ kind: 'gstr3b', period: thisMonth })).reason).toBe('SIGN_OFF_PERIOD_INVALID');
    expect((await ask({ kind: 'gstr1', period: '2026-19' })).reason).toBe('SIGN_OFF_PERIOD_INVALID');
  });

  it('lets only the accounting firm ask and only the customer answer', async () => {
    expect((await ask({}, 'business-owner')).reason).toBe('SIGN_OFF_PRACTICE_ONLY');
    const one = await asked({ message: 'Please check the year.', dueOn: ANSWER_BY });
    expect(one).toMatchObject({ status: 'waiting', kind: 'year_accounts', message: 'Please check the year.', dueOn: ANSWER_BY, can: { decide: false, cancel: true } });
    expect((await ask()).reason).toBe('SIGN_OFF_ALREADY_ASKED');
    expect((await ask({ dueOn: '2026-04-01' })).reason).toBe('SIGN_OFF_DUE_DATE_PAST');
    expect((await approve(one.id, 'ca-owner')).reason).toBe('SIGN_OFF_CLIENT_ONLY');
    expect((await company('business-owner', 'post', `/sign-offs/${one.id}/cancel`)).reason).toBe('SIGN_OFF_PRACTICE_ONLY');
    // People who only enter data, or only look, never see the profit this way.
    for (const user of ['data-entry-operator', 'auditor']) expect((await company(user, 'get', `/sign-offs/${one.id}`)).status).toBe(403);
    expect((await company('business-owner', 'post', `/sign-offs/${one.id}/approve`, {})).status).toBe(400);
  });
});

describe('the answer', () => {
  it('keeps who approved, under which name and when, and nobody can change that', async () => {
    const one = await asked();
    expect((await read(one.id)).can.decide).toBe(true);
    const res = await approve(one.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const name = (await api.sql<{ n: string }>('SELECT full_name AS n FROM users WHERE id = $1', [users['business-owner']]))[0]!.n;
    expect(res.body).toMatchObject({ status: 'approved', decidedByName: name, can: { decide: false } });
    expect(Date.now() - Date.parse(res.body.decidedAt)).toBeLessThan(60_000);
    expect((await approve(one.id)).reason).toBe('SIGN_OFF_STATE_INVALID');

    for (const change of ["decided_name = 'Someone else'", "decided_at = now() - interval '1 day'", "figures = '{}'", "status = 'waiting'", "period = '2024-04-01'"]) {
      await expect(api.sql(`UPDATE sign_offs SET ${change} WHERE id = $1`, [one.id])).rejects.toThrow(/sign_offs/);
    }
    const log = await api.sql<{ action: string; actor: string }>("SELECT action, actor_user_id AS actor FROM audit_log WHERE entity_id = $1 ORDER BY id", [one.id]);
    expect(log.map((l) => [l.action, l.actor])).toEqual([['sign_off.asked', users['ca-manager']], ['sign_off.approved', users['business-owner']]]);
  });

  it('lets the customer say what is wrong, and the accountant send again', async () => {
    const one = await asked();
    expect((await company('business-owner', 'post', `/sign-offs/${one.id}/ask-changes`, { note: ' ' })).status).toBe(400);
    const res = await company('business-owner', 'post', `/sign-offs/${one.id}/ask-changes`, { note: 'The rent is missing.' });
    expect(res.body).toMatchObject({ status: 'changes_asked', decisionNote: 'The rent is missing.' });
    expect((await approve(one.id)).reason).toBe('SIGN_OFF_STATE_INVALID');
    expect((await read(one.id, 'ca-manager')).can.askAgain).toBe(true);
    const two = await asked();
    expect((await company('ca-manager', 'post', `/sign-offs/${two.id}/cancel`)).body.status).toBe('cancelled');
    const list = (await company('ca-manager', 'get', '/sign-offs')).body;
    expect(list.counts).toMatchObject({ changes_asked: 1, cancelled: 1, waiting: 0 });
  });
});

describe('when the books change', () => {
  it('refuses to approve figures that are not in the books any more, and ends the request', async () => {
    const one = await asked();
    const voucher = await post();
    expect((await approve(one.id)).reason).toBe('SIGN_OFF_FIGURES_CHANGED');
    expect(await read(one.id)).toMatchObject({ status: 'outdated', approvalVoid: false, decidedAt: null });
    await undo(voucher);
  });

  it('takes an approval back, and says so', async () => {
    const one = await asked();
    await approve(one.id);
    const elsewhere = await post('2026-05-10'); // the next year does not touch this one
    expect((await read(one.id)).status).toBe('approved');
    const voucher = await post();
    const list = (await company('ca-manager', 'get', '/sign-offs?status=outdated')).body;
    expect(list.data).toMatchObject([{ id: one.id, status: 'outdated', approvalVoid: true, decidedAt: expect.any(String) }]);
    // The old figures and the old approval stay on file.
    const kept = await read(one.id);
    expect(kept.figures).toEqual(one.figures);
    expect(kept.decidedByName).not.toBeNull();
    const [log] = await api.sql<{ actor: string | null }>("SELECT actor_user_id AS actor FROM audit_log WHERE entity_id = $1 AND action = 'sign_off.outdated'", [one.id]);
    expect(log).toEqual({ actor: null });
    await undo(voucher);
    await undo(elsewhere);
    expect((await read(one.id)).status).toBe('outdated'); // putting the figure back does not bring the approval back
    await asked();
  });

  it('survives closing the year, which only moves the profit into capital', async () => {
    const one = await asked();
    await approve(one.id);
    const fy = ((await company('ca-manager', 'get', '/accounting/financial-years')).body as { id: string; label: string }[]).find((y) => y.label === '2025-26')!.id;
    const year = `/accounting/financial-years/${fy}`;
    const o = (await company('ca-manager', 'get', `${year}/year-end`)).body;
    const closed = await company('ca-manager', 'post', `${year}/close`, {
      acknowledgeWarnings: [...new Set(o.checks.filter((c: { severity: string }) => c.severity === 'warning').map((c: { code: string }) => c.code))],
      expectedLockedThrough: o.lock.current,
      note: 'sign-off test',
      ...(o.target.mode === 'capital_single' || o.target.mode === 'capital_split' ? { appropriation: o.target.suggestion.map((s: { ledgerId: string; sharePercent: string }) => ({ ledgerId: s.ledgerId, sharePercent: s.sharePercent })) } : {}),
    });
    try {
      expect(closed.status, JSON.stringify(closed.body)).toBe(200);
      expect(closed.body.closing.transferVoucherId).not.toBeNull();
      expect((await read(one.id)).status).toBe('approved');
    } finally {
      expect((await company('ca-manager', 'post', `${year}/reopen`, { reason: 'sign-off test is over' })).status).toBe(200);
    }
    expect((await read(one.id)).status).toBe('approved');
  });

  it('checks a GST return too, and leaves it alone once it is filed', async () => {
    const period = '2026-05';
    const one = await asked({ kind: 'gstr3b', period });
    expect(one.figures.highlights.map((h) => h.key)).toEqual(['taxableSales', 'taxDue', 'credit', 'toPay']);
    expect(one).toMatchObject({ dateFrom: '2026-05-01', dateTo: '2026-05-31' });
    await approve(one.id);

    const step = async (action: 'file' | 'reopen' | 'unprepare', body: object) =>
      company('ca-owner', 'post', `/gst/returns/gstr3b/${period}/${action}`, { expectedVersion: (await company('ca-owner', 'get', `/gst/returns/gstr3b/${period}`)).body.version, ...body });
    const filed = await step('file', { filedOn: '2026-06-18', arn: 'AA270626123456A' });
    try {
      expect(filed.status, JSON.stringify(filed.body)).toBe(200);
      expect((await read(one.id)).status).toBe('approved'); // now compared with the return as it was filed
    } finally {
      await step('reopen', { reason: 'sign-off test is over' });
      await step('unprepare', {});
    }
  });
});

describe('the firm and the alerts', () => {
  const told = async (id: string, kind: NotificationKind) =>
    (await api.sql<{ email: string; to: string }>("SELECT split_part(u.email, '@', 1) AS email, n.link->>'to' AS to FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.entity_id = $1 AND n.kind = $2", [id, kind])).map((r) => [r.email.slice(5), r.to]);

  it('shows every customer of the firm in one list, and nothing to another firm', async () => {
    const one = await asked();
    const scope = { 'X-Scope': `ca_firm:${firm}` };
    const res = await api.call('ca-manager', null, 'get', '/practice/sign-offs?status=waiting&search=demo', undefined, scope);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject([{ id: one.id, company: { id: A } }]);
    expect((await api.call('business-owner', null, 'get', '/practice/sign-offs', undefined, scope)).status).toBe(403);
    const B = await api.companyId('Demo Company B');
    expect((await api.call('ca-manager', B, 'get', `/sign-offs/${one.id}`)).reason).toBe('SIGN_OFF_NOT_FOUND');
  });

  it('tells the customer when asked, the accountant when answered, and both when an approval lapses', async () => {
    const { pool } = await import('../../src/db/client.js');
    const { runJob } = await import('../../src/modules/notifications/notifications.service.js');
    const one = await asked({ dueOn: ANSWER_BY });
    const event = (kind: 'asked' | 'approved') => runJob(pool, { kind: 'sign_off', event: { kind, companyId: A, signOffId: one.id } });
    await event('asked');
    await event('asked');
    const askedOf = await told(one.id, 'sign_off_asked');
    expect(askedOf).toContainEqual(['business-owner', 'signOff']);
    expect(askedOf.map(([who]) => who)).not.toEqual(expect.arrayContaining(['data-entry-operator']));
    expect(new Set(askedOf.map(([who]) => who)).size).toBe(askedOf.length);

    await runJob(pool, { kind: 'due_scan' }, new Date(`${ANSWER_BY}T03:00:00Z`));
    expect(await told(one.id, 'sign_off_due')).toContainEqual(['business-owner', 'signOff']);

    await approve(one.id);
    await event('approved');
    const approvedTo = await told(one.id, 'sign_off_approved');
    expect(approvedTo.length).toBeGreaterThan(0);
    expect(approvedTo.every(([, to]) => to === 'practiceSignOff')).toBe(true);

    const voucher = await post();
    await runJob(pool, { kind: 'due_scan' }, new Date(Date.parse(`${ANSWER_BY}T03:00:00Z`) + 86_400_000)); // nobody opened it: the morning check finds it
    expect((await api.sql<{ s: string }>('SELECT status AS s FROM sign_offs WHERE id = $1', [one.id]))[0]!.s).toBe('outdated');
    const lapsed = await told(one.id, 'sign_off_outdated');
    expect(lapsed).toContainEqual(['business-owner', 'signOff']);
    expect(lapsed.some(([, to]) => to === 'practiceSignOff')).toBe(true);
    await undo(voucher);
  }, 60_000);
});
