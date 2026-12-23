import type { TaskDiscussionView, TaskRuleSavedResponse, TaskView } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import type { Client, Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isFirmTasksRoute } from './helpers/t0207-route-partitions.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-2601 / T-2602 / T-2603 - firm tasks, repeating work and the every-client list, against a real database. The suite builds its
 * own firm with three clients and four people, so it neither reads nor changes the demo firm's tasks:
 *   client "a" has staff and manager, "b" has the manager only, "c" has nobody and no GSTIN.
 */

type Who = 'owner' | 'manager' | 'staff' | 'colleague' | 'otherOwner' | 'clientOwner';
type ClientKey = 'a' | 'b' | 'c';
interface Reply<T> {
  status: number;
  body: T;
  reason: string | undefined;
}

let app: FastifyInstance;
let routes: EnumeratedRoute[];
let db: Client;
let pool: Pool;
let runScan: (pool: Pool) => Promise<{ firms: number; created: number; errored: number }>;
let firmId: string;
let otherFirmId: string;
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who, string>;
const company = {} as Record<ClientKey, string>;

async function day(offset: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date + $1::int)::text AS d`, [offset]);
  return rows[0]!.d;
}

async function call<T = TaskView>(who: Who, method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object): Promise<Reply<T>> {
  const scope = `ca_firm:${who === 'otherOwner' ? otherFirmId : firmId}`;
  const req = request(app.server)[method](`/api/v1/practice/tasks${path}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Scope', scope);
  const res = await (body ? req.send(body) : req);
  const error = (res.body as { error?: { reason?: string; details?: { reason?: string } } }).error;
  return { status: res.status, body: res.body as T, reason: error?.reason ?? error?.details?.reason };
}

const newTask = async (who: Who, body: object): Promise<TaskView> => {
  const res = await call(who, 'post', '', body);
  expect(res.status).toBe(201);
  return res.body;
};
const rule = (title: string, extra: object = {}): object => ({
  title,
  priority: 'normal',
  frequency: 'monthly',
  dueDay: 28,
  dueMonthOffset: 0,
  leadDays: 31,
  appliesTo: 'all',
  assignTo: 'none',
  ...extra,
});
const countTasks = async (ruleId: string): Promise<number> => (await db.query(`SELECT 1 FROM firm_tasks WHERE rule_id = $1`, [ruleId])).rowCount ?? 0;

beforeAll(async () => {
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const own = await createForeignFixtures(db, 'firm-tasks');
  const other = await createForeignFixtures(db, 'firm-tasks-other');
  firmId = own.foreignCaFirmId;
  otherFirmId = other.foreignCaFirmId;

  const people: [Who, string, string][] = [
    ['owner', 'ca-owner', firmId],
    ['manager', 'ca-manager', firmId],
    ['staff', 'ca-staff', firmId],
    ['colleague', 'ca-staff', firmId],
    ['otherOwner', 'ca-owner', otherFirmId],
  ];
  const emails = {} as Record<Who, string>;
  for (const [who, roleSlug, scopeId] of people) {
    const user = await createScopedUser(db, { tag: `tasks-${who}`, roleSlug, scopeType: 'ca_firm', scopeId });
    ids[who] = user.userId;
    emails[who] = user.email;
  }

  const team: Record<ClientKey, Who[]> = { a: ['staff', 'colleague', 'manager'], b: ['manager'], c: [] };
  for (const key of ['a', 'b', 'c'] as const) {
    const gstin = key === 'c' ? null : `27AAAAA${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}A1Z5`;
    const made = await db.query<{ id: string }>(`INSERT INTO companies (name, partner_id, state_code, gstin) VALUES ($1, $2, '27', $3) RETURNING id`, [`Task client ${key}`, own.foreignPartnerId, gstin]);
    company[key] = made.rows[0]!.id;
    const engagement = await db.query<{ id: string }>(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3) RETURNING id`, [firmId, company[key], own.foreignPartnerId]);
    for (const who of team[key]) {
      await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [engagement.rows[0]!.id, firmId, company[key], ids[who]]);
    }
  }

  const clientUser = await createScopedUser(db, { tag: 'tasks-client', roleSlug: 'business-owner', scopeType: 'company', scopeId: company.a });
  ids.clientOwner = clientUser.userId;
  emails.clientOwner = clientUser.email;

  const { buildApp } = await import('../../src/app.js');
  ({ pool } = await import('../../src/db/client.js'));
  ({ runScan } = await import('../../src/modules/tasks/tasks.rules.scan.js'));
  app = buildApp();
  // Records every route while the app starts, so it has to be asked for first.
  routes = enumerateRoutes(app);
  await readyTestApp(app);
  for (const who of Object.keys(emails) as Who[]) {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email: emails[who], password: FIXTURE_PASSWORD });
    if (res.status !== 200) throw new Error(`login as ${who} failed: ${res.status}`);
    tokens[who] = (res.body as { accessToken: string }).accessToken;
  }
}, 60_000);

afterAll(async () => {
  // Switched off, so a scan in another suite or a dev server does not keep adding tasks for this firm.
  await db.query(`UPDATE firm_task_rules SET active = false WHERE ca_firm_id = $1`, [firmId]);
  await app.close();
  await db.end();
});

describe('every route', () => {
  it('needs a sign-in, and refuses someone from the client company', async () => {
    const ours = routes.filter(isFirmTasksRoute);
    expect(ours.length).toBe(19);
    for (const { method, url } of ours) {
      const path = url.replace(/:\w+/g, ids.owner);
      const verb = method.toLowerCase() as 'get' | 'post' | 'put' | 'delete';
      expect([method, url, (await request(app.server)[verb](path)).status]).toEqual([method, url, 401]);
      const refused = await request(app.server)[verb](path).set('Authorization', `Bearer ${tokens.clientOwner}`).set('X-Scope', `ca_firm:${firmId}`).send(verb === 'get' ? undefined : {});
      expect([method, url, refused.status]).toEqual([method, url, 403]);
    }
  });
});

describe('tasks: who may do what', () => {
  it('a manager gives work to someone on the client, who can move it along but not rewrite or delete it', async () => {
    const task = await newTask('manager', { title: 'Collect bank papers', companyId: company.a, dueOn: await day(3), assigneeId: ids.staff });
    expect(task.assignee?.id).toBe(ids.staff);
    expect(task.dueSoon).toBe(true);

    const started = await call('staff', 'put', `/${task.id}`, { status: 'in_progress', expectedVersion: 1 });
    expect([started.status, started.body.status]).toEqual([200, 'in_progress']);
    const renamed = await call('staff', 'put', `/${task.id}`, { title: 'Renamed', expectedVersion: 2 });
    expect([renamed.status, renamed.reason]).toEqual([403, 'TASK_NOT_ALLOWED']);
    const colleague = await call('colleague', 'put', `/${task.id}`, { status: 'done', expectedVersion: 2 });
    expect([colleague.status, colleague.reason]).toEqual([403, 'TASK_NOT_ALLOWED']);
    expect((await call('staff', 'delete', `/${task.id}`)).status).toBe(403);

    const done = await call('staff', 'put', `/${task.id}`, { status: 'done', expectedVersion: 2 });
    expect(done.body.completedAt).not.toBeNull();
    const reopened = await call('staff', 'put', `/${task.id}`, { status: 'pending', expectedVersion: 3 });
    expect(reopened.body.completedAt).toBeNull();
  });

  it('refuses a change made on an old copy', async () => {
    const task = await newTask('manager', { title: 'Two people edit', companyId: company.a });
    expect((await call('manager', 'put', `/${task.id}`, { priority: 'high', expectedVersion: 1 })).status).toBe(200);
    const stale = await call('manager', 'put', `/${task.id}`, { priority: 'low', expectedVersion: 1 });
    expect([stale.status, stale.reason]).toEqual([409, 'TASK_VERSION_CONFLICT']);
  });

  it('staff cannot give work to others, but can take what nobody has, and only that', async () => {
    const pushed = await call('staff', 'post', '', { title: 'Push to manager', companyId: company.a, assigneeId: ids.manager });
    expect([pushed.status, pushed.reason]).toEqual([403, 'TASK_ASSIGN_NOT_ALLOWED']);

    const task = await newTask('manager', { title: 'Open to anyone', companyId: company.a });
    const taken = await call('staff', 'put', `/${task.id}`, { assigneeId: ids.staff, expectedVersion: 1 });
    expect([taken.status, taken.body.assignee?.id]).toEqual([200, ids.staff]);
    const stolen = await call('colleague', 'put', `/${task.id}`, { assigneeId: ids.colleague, expectedVersion: 2 });
    expect([stolen.status, stolen.reason]).toEqual([403, 'TASK_ASSIGN_NOT_ALLOWED']);
  });

  it('refuses someone who does not work on the client, and a due date already past', async () => {
    const wrongPerson = await call('manager', 'post', '', { title: 'For client b', companyId: company.b, assigneeId: ids.staff });
    expect([wrongPerson.status, wrongPerson.reason]).toEqual([422, 'TASK_ASSIGNEE_INVALID']);
    const late = await call('manager', 'post', '', { title: 'Late already', dueOn: await day(-1) });
    expect([late.status, late.reason]).toEqual([422, 'TASK_DUE_DATE_PAST']);
    expect((await call('manager', 'post', '', { title: 'Bad date', dueOn: '2026-02-31' })).status).toBe(400);
  });
});

describe('steps and comments', () => {
  const talk = (who: Who, method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object) => call<TaskDiscussionView>(who, method, path, body);

  it('the person doing the task ticks its steps; a colleague may only comment', async () => {
    const task = await newTask('manager', { title: 'File the return', companyId: company.a, assigneeId: ids.staff });
    expect([task.steps, task.comments]).toEqual([{ total: 0, done: 0 }, 0]);
    await talk('manager', 'post', `/${task.id}/steps`, { title: 'Match the purchases' });
    const two = await talk('staff', 'post', `/${task.id}/steps`, { title: '  Check the tax  ' });
    expect(two.body.steps.map((s) => s.title)).toEqual(['Match the purchases', 'Check the tax']);

    const first = two.body.steps[0]!.id;
    const ticked = await talk('staff', 'put', `/${task.id}/steps/${first}`, { done: true });
    expect([ticked.body.steps[0]!.done, ticked.body.steps[0]!.doneBy?.id]).toEqual([true, ids.staff]);
    // Ticking again does not hand the credit to someone else.
    expect((await talk('manager', 'put', `/${task.id}/steps/${first}`, { done: true, title: 'Match all purchases' })).body.steps[0]!.doneBy?.id).toBe(ids.staff);

    const refused = await talk('colleague', 'put', `/${task.id}/steps/${first}`, { done: false });
    expect([refused.status, refused.reason]).toEqual([403, 'TASK_NOT_ALLOWED']);
    expect((await talk('colleague', 'get', `/${task.id}/discussion`)).body.can).toEqual({ steps: false, comment: true });
    expect((await talk('colleague', 'post', `/${task.id}/comments`, { body: 'The client sent two more bills.' })).status).toBe(200);

    // The counts travel with the task, and its version has not moved, so an open form is still good.
    const fresh = await call('staff', 'get', `/${task.id}`);
    expect([fresh.body.steps, fresh.body.comments, fresh.body.version]).toEqual([{ total: 2, done: 1 }, 1, 1]);

    const removed = await talk('staff', 'delete', `/${task.id}/steps/${first}`);
    expect(removed.body.steps).toHaveLength(1);
    const gone = await talk('staff', 'put', `/${task.id}/steps/${first}`, { done: false });
    expect([gone.status, gone.reason]).toEqual([404, 'TASK_STEP_NOT_FOUND']);
  });

  it('only the author changes a comment; the author or a manager removes it', async () => {
    const task = await newTask('manager', { title: 'Talk it over', companyId: company.a });
    const said = await talk('staff', 'post', `/${task.id}/comments`, { body: 'Waiting for the bank papers' });
    const id = said.body.comments[0]!.id;
    expect(said.body.comments[0]!.can).toEqual({ edit: true, delete: true });
    expect((await talk('manager', 'get', `/${task.id}/discussion`)).body.comments[0]!.can).toEqual({ edit: false, delete: true });

    for (const [who, method] of [['manager', 'put'], ['colleague', 'put'], ['colleague', 'delete']] as const) {
      const res = await talk(who, method, `/${task.id}/comments/${id}`, method === 'put' ? { body: 'Changed' } : undefined);
      expect([who, method, res.status, res.reason]).toEqual([who, method, 403, 'TASK_COMMENT_NOT_ALLOWED']);
    }
    const edited = await talk('staff', 'put', `/${task.id}/comments/${id}`, { body: 'The papers came' });
    expect([edited.body.comments[0]!.body, edited.body.comments[0]!.editedAt !== null]).toEqual(['The papers came', true]);
    expect((await talk('manager', 'delete', `/${task.id}/comments/${id}`)).body.comments).toEqual([]);
    expect((await talk('staff', 'put', `/${task.id}/comments/${id}`, { body: 'Back' })).reason).toBe('TASK_COMMENT_NOT_FOUND');
  });

  it('refuses empty words, a step from another task, and anyone who cannot see the task', async () => {
    const task = await newTask('manager', { title: 'Hidden work', companyId: company.b });
    const other = await newTask('manager', { title: 'Other work', companyId: company.b });
    const step = (await talk('manager', 'post', `/${other.id}/steps`, { title: 'Theirs' })).body.steps[0]!.id;
    expect((await talk('manager', 'put', `/${task.id}/steps/${step}`, { done: true })).reason).toBe('TASK_STEP_NOT_FOUND');
    expect((await talk('manager', 'post', `/${task.id}/steps`, { title: '   ' })).status).toBe(400);
    expect((await talk('manager', 'post', `/${task.id}/comments`, { body: '' })).status).toBe(400);
    for (const who of ['staff', 'otherOwner'] as const) {
      expect((await talk(who, 'get', `/${task.id}/discussion`)).status).toBe(404);
      expect((await talk(who, 'post', `/${task.id}/comments`, { body: 'Hello' })).status).toBe(404);
    }
  });

  it('the audit log says that someone commented, never what they wrote', async () => {
    const task = await newTask('manager', { title: 'Audited talk', companyId: company.a });
    await talk('staff', 'post', `/${task.id}/comments`, { body: 'Very private words' });
    const { rows } = await db.query<{ action: string; summary: unknown }>(`SELECT action, summary FROM audit_log WHERE entity_id = $1 AND action = 'firm_task.comment_added'`, [task.id]);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain('private');
  });
});

describe('tasks: who may see what', () => {
  it('staff see only their clients, and the firm\'s own work stays between its maker and assignee', async () => {
    const forB = await newTask('manager', { title: 'Client b papers', companyId: company.b });
    const hidden = await call('staff', 'get', `/${forB.id}`);
    expect([hidden.status, hidden.reason]).toEqual([404, 'TASK_NOT_FOUND']);

    const own = await newTask('owner', { title: 'Renew firm licence' });
    expect(own.company).toBeNull();
    expect((await call('manager', 'get', `/${own.id}`)).status).toBe(404);
  });

  it('another firm sees nothing and cannot use our clients', async () => {
    const task = await newTask('manager', { title: 'Private to us', companyId: company.b });
    expect((await call('otherOwner', 'get', `/${task.id}`)).status).toBe(404);
    expect((await call<{ total: number }>('otherOwner', 'get', '')).body.total).toBe(0);
    const borrowed = await call('otherOwner', 'post', '', { title: 'Not our client', companyId: company.b });
    expect([borrowed.status, borrowed.reason]).toEqual([422, 'TASK_CLIENT_INVALID']);
  });

  it('the client itself reads no tasks at the database level', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.scope_type', 'company', true), set_config('app.company_id', $1, true)`, [company.a]);
      expect((await client.query(`SELECT 1 FROM firm_tasks`)).rowCount).toBe(0);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});

describe('repeating work', () => {
  it('only the firm owner may set it up', async () => {
    for (const who of ['manager', 'staff'] as const) expect((await call(who, 'post', '/rules', rule('Not allowed'))).status).toBe(403);
    expect((await call('manager', 'get', '/rules')).reason).toBe('TASK_RULE_NOT_ALLOWED');
  });

  it('creates one task per client, gives it to the client\'s only staff member, and never twice', async () => {
    const saved = await call<TaskRuleSavedResponse>('owner', 'post', '/rules', rule('Monthly books', { assignTo: 'client_staff' }));
    expect(saved.status).toBe(201);
    const id = saved.body.rule.id;
    const total = await countTasks(id);
    expect(saved.body.created).toBe(total);
    expect(total % 3).toBe(0);
    expect(total).toBeGreaterThan(0);

    const { rows } = await db.query<{ company_id: string; assignee_id: string | null }>(`SELECT DISTINCT company_id, assignee_id FROM firm_tasks WHERE rule_id = $1`, [id]);
    expect(Object.fromEntries(rows.map((r) => [r.company_id, r.assignee_id]))).toEqual({ [company.a]: null, [company.b]: ids.manager, [company.c]: null });

    // A deleted task counts as made, so saving again brings nothing back.
    const one = await db.query<{ id: string }>(`SELECT id FROM firm_tasks WHERE rule_id = $1 AND company_id = $2 LIMIT 1`, [id, company.b]);
    expect((await call('owner', 'delete', `/${one.rows[0]!.id}`)).status).toBe(204);
    const again = await call<TaskRuleSavedResponse>('owner', 'put', `/rules/${id}`, rule('Monthly books', { assignTo: 'client_staff', expectedVersion: 1 }));
    expect([again.status, again.body.created]).toEqual([200, 0]);
  });

  it('covers GST clients or chosen clients only, and refuses a stranger', async () => {
    const gst = await call<TaskRuleSavedResponse>('owner', 'post', '/rules', rule('GST clients', { appliesTo: 'gst' }));
    expect(gst.body.rule.clientCount).toBe(2);
    const chosen = await call<TaskRuleSavedResponse>('owner', 'post', '/rules', rule('Chosen', { appliesTo: 'selected', companyIds: [company.c] }));
    expect(chosen.body.rule.companies).toEqual([{ id: company.c, name: 'Task client c' }]);
    expect((await call('owner', 'post', '/rules', rule('Nobody chosen', { appliesTo: 'selected' }))).status).toBe(400);
    const foreign = await db.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
    const stranger = await call('owner', 'post', '/rules', rule('Stranger', { appliesTo: 'selected', companyIds: [foreign.rows[0]!.id] }));
    expect([stranger.status, stranger.reason]).toEqual([422, 'TASK_CLIENT_INVALID']);
  });

  it('two daily scans at once fill a gap exactly once, and a paused rule makes nothing', async () => {
    const saved = await call<TaskRuleSavedResponse>('owner', 'post', '/rules', rule('Scanned'));
    const id = saved.body.rule.id;
    const expected = await countTasks(id);
    await db.query(`DELETE FROM firm_tasks WHERE rule_id = $1`, [id]);

    const results = await Promise.all([runScan(pool), runScan(pool)]);
    expect(results.map((r) => r.errored)).toEqual([0, 0]);
    expect(await countTasks(id)).toBe(expected);

    const paused = await call<TaskRuleSavedResponse>('owner', 'put', `/rules/${id}`, rule('Scanned', { active: false, expectedVersion: 1 }));
    expect(paused.body.rule.active).toBe(false);
    await db.query(`DELETE FROM firm_tasks WHERE rule_id = $1`, [id]);
    await runScan(pool);
    expect(await countTasks(id)).toBe(0);
  });

  it('stopping it keeps the tasks it made', async () => {
    const saved = await call<TaskRuleSavedResponse>('owner', 'post', '/rules', rule('Stopped later'));
    const before = await countTasks(saved.body.rule.id);
    expect((await call('owner', 'delete', `/rules/${saved.body.rule.id}`)).status).toBe(204);
    expect(await countTasks(saved.body.rule.id)).toBe(before);
  });
});

describe('every client on one screen', () => {
  interface Clients {
    total: number;
    totals: Record<string, number>;
    data: { company: { id: string }; overdue: number; next: { id: string } | null }[];
  }

  it('shows each reachable client once, the late one first', async () => {
    const late = await newTask('manager', { title: 'Missed deadline', companyId: company.b, dueOn: await day(1) });
    await db.query(`UPDATE firm_tasks SET due_on = $2 WHERE id = $1`, [late.id, await day(-5)]);

    const all = await call<Clients>('owner', 'get', '/clients');
    expect([all.status, all.body.total, all.body.totals['clients']]).toEqual([200, 3, 3]);
    expect(all.body.data[0]?.company.id).toBe(company.b);
    expect(all.body.data[0]?.next?.id).toBe(late.id);
    expect((await call<Clients>('owner', 'get', '/clients?show=overdue')).body.data.map((r) => r.company.id)).toEqual([company.b]);
    expect((await call<Clients>('staff', 'get', '/clients')).body.data.map((r) => r.company.id)).toEqual([company.a]);
  });
});
