import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { env } from '../config/env.js';
import * as schema from './schema/index.js';

function createPool(): Pool {
  const created = new Pool({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  // A connection-level error (e.g. Postgres restarting) on an idle pool client
  // must not crash the process — query call sites and the health check already
  // handle a failed connection/query explicitly.
  created.on('error', (err) => {
    console.error('Unexpected Postgres pool error:', err.message);
  });
  return created;
}

/** One connection per authenticated request, held until its transaction ends (tenancy.plugin.ts); also jobs and public routes. */
export const pool = createPool();

/**
 * For short queries made while a `pool` connection may already be held: permission and session reads (`db` below), and
 * audit rows written outside the request transaction. Taking a second connection from `pool` there deadlocks: ten
 * requests at once hold all ten and each waits for one more, until they time out as 500s.
 *
 * Code holding a `sidePool` connection must never ask `pool` for one.
 */
export const sidePool = createPool();

export const db = drizzle(sidePool, { schema });
