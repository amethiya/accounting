import type { FastifyInstance } from 'fastify';
import request from 'supertest';

import { demoEmail, DEMO_PASSWORD } from './live-env.js';

/**
 * Shared, tiny fixture helpers for the T-0301 (masters) test suites —
 * mirrors the local `login()` every T-0209 file already redefines for
 * itself, but factored out once here because ~14 new masters test files
 * would otherwise each hand-copy it (unlike the three-file T-0209 suite this
 * pattern started in).
 */

export async function loginAs(app: FastifyInstance, slug: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email: demoEmail(slug), password: DEMO_PASSWORD });
  if (res.status !== 200) throw new Error(`login as demo-${slug} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { accessToken: string }).accessToken;
}

/** GET a masters list resource, scoped to `companyId`, filtered by `search`, and returns the first row's `id` — or `undefined`. Used to look up a provisioned system row (e.g. the "Sundry Debtors" ledger group) by name without hand-copying its id. */
export async function findMasterIdByExactName(
  app: FastifyInstance,
  token: string,
  companyId: string,
  resource: string,
  name: string,
): Promise<string | undefined> {
  const res = await request(app.server)
    .get(`/api/v1/masters/${resource}`)
    .query({ search: name, status: 'all', pageSize: 200 })
    .set('Authorization', `Bearer ${token}`)
    .set('X-Company-Id', companyId);
  if (res.status !== 200) throw new Error(`GET /masters/${resource}?search=${name} failed: ${res.status} ${JSON.stringify(res.body)}`);
  const rows = (res.body as { data: { id: string; name: string }[] }).data;
  return rows.find((r) => r.name === name)?.id;
}
