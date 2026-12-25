// Where the test copy of the app runs. These addresses are different from the ones you use while developing,
// so the tests never touch your own data and both can run at the same time.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TESTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_DIR = resolve(TESTS_DIR, '..');
export const WORK_DIR = resolve(TESTS_DIR, '.app');

export const PORTS = { api: 3400, admin: 5474, web: 5475, site: 5477, phone: 5478, parser: 8400, postgres: 5543, redis: 6480 };

export const WEB_URL = `http://localhost:${PORTS.web}`;
export const ADMIN_URL = `http://localhost:${PORTS.admin}`;
export const SITE_URL = `http://localhost:${PORTS.site}`;
/** The phone app, opened in a browser at the size of a phone. */
export const PHONE_URL = `http://localhost:${PORTS.phone}`;
export const API_URL = `http://localhost:${PORTS.api}/api/v1`;
export const READY_URL = `http://localhost:${PORTS.api + 1}`;

// Only for computers without Docker: point these at a Postgres and a Redis kept for testing. The database is deleted and made again at every run.
export const OWN_SERVERS = Boolean(process.env.AUTOTEST_POSTGRES_URL && process.env.AUTOTEST_REDIS_URL);
export const POSTGRES_URL = process.env.AUTOTEST_POSTGRES_URL ?? `postgresql://books:books@localhost:${PORTS.postgres}/postgres`;
export const REDIS_URL = process.env.AUTOTEST_REDIS_URL ?? `redis://localhost:${PORTS.redis}/0`;
export const DATABASE = 'vitta_autotest';

export const PASSWORD = 'Demo@12345';
