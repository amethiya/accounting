import { and, eq, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { env } from '../config/env.js';
import * as schema from '../db/schema/index.js';
import { seedBrands } from '../db/seeds/seed-brands.js';
import { seedGst } from '../db/seeds/seed-gst.js';
import { seedRbac } from '../db/seeds/seed-rbac.js';
import { hashPassword } from '../lib/password.js';

/**
 * `pnpm db:setup`: makes a migrated database ready for real use, WITHOUT demo data. The Docker `migrate` step runs it
 * after every `db:migrate`, so each part may run again and again:
 *
 *   1. the runtime role gets the password from DATABASE_URL (migration 0001 creates it with a well-known one)
 *   2. permissions, system roles and the platform brand
 *   3. the first Super Admin, from FIRST_ADMIN_EMAIL and FIRST_ADMIN_PASSWORD, only while there is none
 *   4. the platform GST rules and unit codes, which record a Super Admin as their author
 *
 * Never run `db:seed` on a server: its demo logins share a password that is published in the README.
 */
async function setRuntimePassword(pool: pg.Pool): Promise<void> {
  const runtime = new URL(env.DATABASE_URL);
  const owner = new URL(env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL);
  if (runtime.username === owner.username) return;
  const role = pg.escapeIdentifier(decodeURIComponent(runtime.username));
  const password = pg.escapeLiteral(decodeURIComponent(runtime.password));
  await pool.query(`ALTER ROLE ${role} PASSWORD ${password}`);
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

async function ensureFirstAdmin(db: Db): Promise<string | null> {
  const { roles, userRoleAssignments, users } = schema;
  const [role] = await db.select({ id: roles.id }).from(roles).where(and(eq(roles.slug, 'super-admin'), isNull(roles.partnerId))).limit(1);
  if (!role) throw new Error('The super-admin role is missing.');

  const [existing] = await db.select({ id: userRoleAssignments.userId }).from(userRoleAssignments).where(eq(userRoleAssignments.roleId, role.id)).limit(1);
  if (existing) return existing.id;

  const { FIRST_ADMIN_EMAIL: email, FIRST_ADMIN_PASSWORD: password } = env;
  if (!email || !password) return null;

  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ email, fullName: 'Super Admin', passwordHash, status: 'active' }).returning({ id: users.id });
    if (!user) throw new Error('The first admin could not be created.');
    await tx.insert(userRoleAssignments).values({ userId: user.id, roleId: role.id, scopeType: 'platform', scopeId: null });
    console.warn('setup: first Super Admin created.');
    return user.id;
  });
}

async function main(): Promise<void> {
  const pool = new pg.Pool({ connectionString: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL });
  const db = drizzle(pool, { schema });
  try {
    await setRuntimePassword(pool);
    await seedRbac(db);
    await seedBrands(pool);
    const adminId = await ensureFirstAdmin(db);
    if (adminId) await seedGst(db, pool, adminId);
    else console.warn('setup: there is no Super Admin yet. Set FIRST_ADMIN_EMAIL and FIRST_ADMIN_PASSWORD, then run this again.');
  } finally {
    await pool.end();
  }
}

main()
  .then(() => {
    console.warn('Setup complete.');
    process.exit(0);
  })
  .catch((error: unknown) => {
    console.error('Setup failed:', error);
    process.exit(1);
  });
