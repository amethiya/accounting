import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// The workspace keeps one .env at the repo root; drizzle-kit runs with this
// package (Backend/api) as its working directory, so point dotenv at the root
// explicitly. A relative path is used rather than import.meta.dirname because
// drizzle-kit bundles this file as CommonJS, where import.meta is empty.
config({ path: '../../.env' });
config();

const databaseUrl = process.env['DATABASE_URL'];

if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL must be set to run drizzle-kit (copy .env.example to .env at the repo root).',
  );
}

/**
 * Drizzle-kit CLI configuration (db:generate). The programmatic migration
 * runner used by `pnpm db:migrate` lives separately in src/db/migrate.ts.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});
