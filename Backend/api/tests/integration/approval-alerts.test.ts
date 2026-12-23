// Side effect first: points the environment at the seeded scratch database.
import './helpers/live-env.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startLiveApi, type LiveApi } from './helpers/live-api.js';
import type { ReviewDomainEvent } from '../../src/modules/review/review.types.js';

/** Alerts follow the approval level that is waiting (T-5301 with T-2601): the right people, level by level, once each. */
describe('alerts and approval levels', () => {
  let api: LiveApi;
  let A = '';
  let role: Record<string, string> = {};
  let ledgers: string[] = [];
  const users: Record<string, string> = {};

  async function submitted(amount: string) {
    const draft = await api.call('accountant-manager', A, 'post', '/accounting/vouchers', {
      type: 'journal', date: '2026-12-10', narration: 'approval alerts test', post: false,
      lines: [{ ledgerId: ledgers[0], debit: amount, credit: '0.00' }, { ledgerId: ledgers[1], debit: '0.00', credit: amount }],
    });
    const doc = draft.body.voucher ?? draft.body;
    const res = await api.call('accountant-manager', A, 'post', '/review/submissions', { documentType: 'manual_voucher', documentId: doc.id, documentVersion: doc.version });
    expect(res.status).toBeLessThan(300);
    return res.body.item as { id: string; documentId: string };
  }
  const approve = async (user: string, item: { id: string }, expectedVersion: number) =>
    expect((await api.call(user, A, 'post', `/review/items/${item.id}/approve`, { expectedVersion, confirmed: true })).status).toBe(200);

  /** What the background job would store for this event: who is told, and under which key. */
  async function alertsFor(item: { id: string; documentId: string }, kind: ReviewDomainEvent['kind'], actor: string) {
    const { pool } = await import('../../src/db/client.js');
    const tenancy = await import('../../src/modules/tenancy/tenancy.service.js');
    const { reviewAlerts } = await import('../../src/modules/notifications/notifications.events.js');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await tenancy.openJobPlatformSession(client);
      const drafts = await reviewAlerts(client, {
        kind, companyId: A, itemId: item.id, documentType: 'manual_voucher', documentId: item.documentId, actorId: users[actor]!,
        submittedBy: users['accountant-manager']!, createdBy: users['accountant-manager']!, route: 'practice', caFirmId: null, at: '2026-12-10T00:00:00.000Z',
      });
      return { told: drafts.map((d) => Object.keys(users).find((slug) => users[slug] === d.userId)).sort(), keys: [...new Set(drafts.map((d) => d.dedupeKey))] };
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }
  const addRule = (roles: string[]) =>
    api.call('ca-owner', A, 'post', '/settings/approval-rules', {
      name: 'Alerts', route: 'practice', documentType: 'manual_voucher', minAmount: '100000.00', maxAmount: null, isActive: true, roleIds: roles.map((r) => role[r]),
    });

  beforeAll(async () => {
    api = await startLiveApi();
    A = await api.companyId('Demo Company A');
    for (const u of await api.sql<{ id: string; email: string }>("SELECT id, email FROM users WHERE email LIKE 'demo-%'")) users[u.email.slice(5).split('@')[0]!] = u.id;
    await api.sql('DELETE FROM approval_rules WHERE company_id = $1', [A]);
    role = Object.fromEntries((await api.call('ca-owner', A, 'get', '/settings/approval-rules')).body.roleOptions.map((r: { slug: string; id: string }) => [r.slug, r.id]));
    ledgers = (await api.sql<{ id: string }>("SELECT id FROM ledgers WHERE company_id = $1 AND name IN ('Audit Fees', 'Bank Charges')", [A])).map((l) => l.id);
  }, 60_000);
  afterAll(async () => {
    if (!api) return;
    await api.sql('DELETE FROM approval_rules WHERE company_id = $1', [A]);
    await api.close();
  });

  it('tells the first level on submission, the next level after each approval, and the author at the end', async () => {
    expect((await addRule(['ca-manager', 'ca-owner'])).status).toBe(201);
    const item = await submitted('100000.00');
    const first = await alertsFor(item, 'submitted', 'accountant-manager');
    expect(first.told).toEqual(['ca-manager']);

    await approve('ca-manager', item, 1);
    const second = await alertsFor(item, 'level_approved', 'ca-manager');
    expect(second.told).toContain('ca-owner');
    expect(second.told).not.toContain('ca-manager');
    expect(second.told).not.toContain('accountant-manager');
    expect(second.keys).toHaveLength(1);
    expect(second.keys).not.toEqual(first.keys);

    await approve('ca-owner', item, 2);
    expect((await alertsFor(item, 'level_approved', 'ca-manager')).told).toEqual([]); // a late job: nothing waits any more
    expect((await alertsFor(item, 'approved', 'ca-owner')).told).toEqual(['accountant-manager']);
  });

  it('uses one key per level, so the same people are not told twice', async () => {
    const item = await submitted('100000.00');
    await approve('ca-manager', item, 1);
    expect((await alertsFor(item, 'submitted', 'accountant-manager')).keys).toEqual((await alertsFor(item, 'level_approved', 'ca-manager')).keys);
  });

  it('tells every usual reviewer when no rule applies', async () => {
    const item = await submitted('500.00');
    expect((await alertsFor(item, 'submitted', 'accountant-manager')).told).toContain('ca-manager');
  });
});
