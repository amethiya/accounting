import { relations, sql } from 'drizzle-orm';
import {
  index,
  inet,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  boolean,
} from 'drizzle-orm/pg-core';

import { sessionRevokeReason, userStatus } from './enums.ts';

/**
 * Users and their sessions.
 *
 * A user is global — the same person may hold roles in several companies, CA
 * firms or partners — so this table carries no tenant column. What they can
 * reach comes from `user_role_assignments`.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    /** argon2id. Null while a user is invited but has not set a password yet. */
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    status: userStatus('status').notNull().default('invited'),
    /** Set while the password was made by someone else: it must be replaced at the next sign-in and stops working after this time. */
    passwordExpiresAt: timestamp('password_expires_at', { withTimezone: true }),
    /** T-0702: the user's language (validated by Zod `localeCode`). Null = follow the company or brand default. */
    locale: text('locale'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    /** TOTP secret, encrypted at rest. Never returned by any endpoint. */
    mfaSecret: text('mfa_secret'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('users_email_key').on(sql`lower(${table.email})`)],
);

/** Single-use MFA recovery codes, stored hashed. */
export const userMfaRecoveryCodes = pgTable(
  'user_mfa_recovery_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('user_mfa_recovery_codes_user_id_idx').on(table.userId)],
);

/**
 * One row per sign-in. See `docs/security/single-active-session.md`.
 *
 * Rows are never deleted — they are the security trail. A second login sets
 * `revoked_at` with reason `superseded` on every other live session for that
 * user, and the Redis key `session:{id}` is dropped so the old access token
 * stops being accepted immediately rather than at expiry.
 */
export const userSessions = pgTable(
  'user_sessions',
  {
    /** This id is the `sid` claim carried by every access token. */
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the refresh token. The token itself is never stored. */
    refreshTokenHash: text('refresh_token_hash').notNull(),
    /**
     * T-0605: the hash that was current before the latest rotation, accepted
     * for REFRESH_REUSE_GRACE_SECONDS after `refreshRotatedAt` so a rotated
     * token that never reached the client does not strand the session.
     */
    previousRefreshTokenHash: text('previous_refresh_token_hash'),
    refreshRotatedAt: timestamp('refresh_rotated_at', { withTimezone: true }),
    /** `web` or `phone`: one live session of each. */
    client: text('client').notNull().default('web').$type<'web' | 'phone'>(),
    deviceLabel: text('device_label'),
    userAgent: text('user_agent'),
    ipAddress: inet('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: sessionRevokeReason('revoked_reason'),
  },
  (table) => [
    /** The supersede query runs on every login, so it gets its own partial index. */
    index('user_sessions_live_by_user_idx')
      .on(table.userId)
      .where(sql`${table.revokedAt} is null`),
    uniqueIndex('user_sessions_refresh_token_hash_key').on(table.refreshTokenHash),
    index('user_sessions_previous_refresh_token_hash_idx')
      .on(table.previousRefreshTokenHash)
      .where(sql`${table.previousRefreshTokenHash} is not null`),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(userSessions),
  recoveryCodes: many(userMfaRecoveryCodes),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, { fields: [userSessions.userId], references: [users.id] }),
}));
