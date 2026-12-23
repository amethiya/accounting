import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { loginAs } from './t0301-fixtures.js';
import { readyTestApp } from './test-app.js';

export interface ApiResult {
  status: number;
  /** The typed reason of an error answer, or null. */
  reason: string | null;
  // The suites assert on the shape they expect; the contract itself is typed in @books/shared.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * The real app on the seeded scratch database (import `./live-env.js` first). `call` signs a demo user in once and sends
 * each request with a fresh idempotency key.
 */
export async function startLiveApi() {
  const { buildApp } = await import('../../../src/app.js');
  const app: FastifyInstance = await readyTestApp(await buildApp());
  const { migrationPool } = await openAdminPool();
  const tokens = new Map<string, string>();

  async function call(user: string, companyId: string | null, method: Method, path: string, body?: object, headers: Record<string, string> = {}): Promise<ApiResult> {
    let token = tokens.get(user);
    if (!token) tokens.set(user, (token = await loginAs(app, user)));
    const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID());
    if (companyId) void req.set('X-Company-Id', companyId);
    for (const [k, v] of Object.entries(headers)) void req.set(k, v);
    const res = body === undefined ? await req : await req.send(body);
    return { status: res.status, reason: res.body?.error?.reason ?? null, body: res.body };
  }

  return {
    app,
    call,
    /** Direct SQL as the owner, for look-ups and clean-up only. */
    sql: async <T extends object>(text: string, params: unknown[] = []): Promise<T[]> => (await migrationPool.query<T>(text, params)).rows,
    companyId: async (name: string): Promise<string> => {
      const { rows } = await migrationPool.query<{ id: string }>('SELECT id FROM companies WHERE name = $1', [name]);
      if (!rows[0]) throw new Error(`demo company ${name} is not seeded`);
      return rows[0].id;
    },
    close: async () => {
      await app.close();
      await migrationPool.end();
    },
  };
}
export type LiveApi = Awaited<ReturnType<typeof startLiveApi>>;

async function openAdminPool() {
  const { default: pg } = await import('pg');
  return { migrationPool: new pg.Pool({ connectionString: process.env['DATABASE_MIGRATION_URL'], max: 2 }) };
}
