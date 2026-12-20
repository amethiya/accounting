import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../config/env.js';
import * as schema from './schema/index.js';
export const pool = new Pool({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
});
// A connection-level error (e.g. Postgres restarting) on an idle pool client
// must not crash the process — query call sites and the health check already
// handle a failed connection/query explicitly.
pool.on('error', (err) => {
    console.error('Unexpected Postgres pool error:', err.message);
});
export const db = drizzle(pool, { schema });
//# sourceMappingURL=client.js.map