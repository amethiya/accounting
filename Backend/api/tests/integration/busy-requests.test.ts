import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';

// First: raises the request limit, so that a refusal below can only come from the database side.
import './helpers/files-env.js';
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * A request holds one database connection until it ends, and reads permissions
 * and the session on the way. When both came from the same ten connections, ten
 * requests at once each waited for an eleventh and all failed with 500s after
 * five seconds. See `sidePool` in `src/db/client.ts`.
 */

let app: FastifyInstance;

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
});

it('more requests at once than there are database connections all succeed, with nothing cached', async () => {
  const { pool } = await import('../../src/db/client.js');
  const { redisConnection } = await import('../../src/jobs/queues.js');
  const signIn = await request(app.server).post('/api/v1/auth/login').send({ email: demoEmail('business-owner'), password: DEMO_PASSWORD });
  const token = signIn.body.accessToken as string;

  const paths = ['/me/profile', '/companies', '/roles', '/audit/facets'];
  const count = (pool.options.max ?? 10) * 3;
  const cached = await redisConnection.keys('perms:*');
  if (cached.length > 0) await redisConnection.del(...cached);

  const statuses = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const res = await request(app.server).get(`/api/v1${paths[i % paths.length]}`).set('Authorization', `Bearer ${token}`);
      return `${paths[i % paths.length]} ${res.status}`;
    }),
  );
  expect(statuses.filter((line) => !line.endsWith(' 200'))).toEqual([]);
}, 30_000);
