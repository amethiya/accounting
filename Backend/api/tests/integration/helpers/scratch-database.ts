import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import './live-env.js';

/**
 * A throwaway database holding the schema as it was right after one migration.
 *
 * An old migration's down script can only run while nothing newer depends on it,
 * so testing it against the fully migrated database stops working as soon as a
 * later migration builds on the same tables. Here the later ones never ran.
 */

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../src/db/migrations');

export const readMigration = (name: string): string => readFileSync(join(MIGRATIONS_DIR, name), 'utf8');

export interface ScratchDatabase {
  /** Table owner (a superuser, so row security does not apply to it): schema changes and fixtures. */
  owner: pg.Client;
  /** The restricted role the live app connects as: anything about row security. */
  app: pg.Client;
  drop: () => Promise<void>;
}

export async function createDatabaseAt(lastTag: string): Promise<ScratchDatabase> {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const last = journal.entries.findIndex((entry) => entry.tag === lastTag);
  if (last === -1) throw new Error(`No migration ${lastTag} in the journal.`);

  const name = `books_scratch_${randomBytes(6).toString('hex')}`;
  const connectionTo = (url: string) => {
    const target = new URL(url);
    target.pathname = `/${name}`;
    return target.toString();
  };
  const admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const owner = new pg.Client({ connectionString: connectionTo(process.env['DATABASE_MIGRATION_URL']!) });
  const app = new pg.Client({ connectionString: connectionTo(process.env['DATABASE_URL']!) });
  const drop = async () => {
    await Promise.allSettled([owner.end(), app.end()]);
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  };
  try {
    await owner.connect();
    for (const entry of journal.entries.slice(0, last + 1)) await owner.query(readMigration(`${entry.tag}.sql`));
    await app.connect();
  } catch (error) {
    await drop();
    throw error;
  }
  return { owner, app, drop };
}
