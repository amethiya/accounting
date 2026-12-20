import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { env } from '../config/env.js';
/**
 * Applies every pending migration in ./migrations, in order, tracking what has
 * already been applied in Postgres itself. Safe to run repeatedly.
 *
 * Migrations connect as the table OWNER, not as the runtime role: row-level
 * security is forced on the tenant tables, and the owner is the only role that
 * may create policies, triggers and roles. The application deliberately uses a
 * different, non-owner connection so those policies actually constrain it.
 */
async function main() {
    const connectionString = env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL;
    const pool = new pg.Pool({ connectionString, max: 1 });
    console.warn('Running database migrations...');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });
    console.warn('Migrations complete.');
    await pool.end();
}
main().catch((error) => {
    console.error('Migration failed:', error);
    process.exitCode = 1;
});
//# sourceMappingURL=migrate.js.map