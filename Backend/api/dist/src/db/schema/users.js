import { char, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { memberStatus, scopeType } from "./enums.js";
import { users } from "./identity.js";
import { caFirms, companies } from "./tenancy.js";
/**
 * Per-scope membership records, owned by the `users` module (T-0702 D1).
 *
 * A membership grants nothing (Q-TEN-04 A): "is a member of S" is derived from
 * role assignments at S. The row carries the join date and, once deactivated,
 * the role snapshot (`previousRoleIds`) that reactivation restores.
 */
export const companyMemberships = pgTable('company_memberships', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id')
        .notNull()
        .references(() => companies.id, { onDelete: 'cascade' }),
    status: memberStatus('status').notNull().default('active'),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    deactivatedBy: uuid('deactivated_by').references(() => users.id),
    previousRoleIds: uuid('previous_role_ids').array().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    uniqueIndex('company_memberships_user_company_key').on(table.userId, table.companyId),
    index('company_memberships_company_id_idx').on(table.companyId),
]);
export const caFirmMemberships = pgTable('ca_firm_memberships', {
    id: uuid('id').primaryKey().defaultRandom(),
    caFirmId: uuid('ca_firm_id')
        .notNull()
        .references(() => caFirms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
    status: memberStatus('status').notNull().default('active'),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    deactivatedBy: uuid('deactivated_by').references(() => users.id),
    previousRoleIds: uuid('previous_role_ids').array().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    uniqueIndex('ca_firm_memberships_firm_user_key').on(table.caFirmId, table.userId),
    index('ca_firm_memberships_user_idx').on(table.userId),
]);
/**
 * T-0703: an invitation to join ONE scope (a company or a CA firm) with 1-10
 * roles of that scope. Only `SHA-256(token)` is stored; a resend replaces it.
 * "Expired" is derived from `expiresAt`, never stored. See migration 0015 for
 * the CHECKs, the pending-uniqueness indexes and the RLS policy.
 */
export const invitationStatus = pgEnum('invitation_status', ['pending', 'accepted', 'revoked']);
export const userInvitations = pgTable('user_invitations', {
    id: uuid('id').primaryKey().defaultRandom(),
    scopeType: scopeType('scope_type').notNull(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    caFirmId: uuid('ca_firm_id').references(() => caFirms.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    roleIds: uuid('role_ids').array().notNull(),
    locale: text('locale'),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    status: invitationStatus('status').notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    sendCount: integer('send_count').notNull().default(1),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull().defaultNow(),
    invitedUserId: uuid('invited_user_id')
        .notNull()
        .references(() => users.id),
    invitedBy: uuid('invited_by')
        .notNull()
        .references(() => users.id),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedBy: uuid('revoked_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    uniqueIndex('user_invitations_token_hash_key').on(table.tokenHash),
    index('user_invitations_company_idx').on(table.companyId, table.status),
    index('user_invitations_firm_idx').on(table.caFirmId, table.status),
]);
//# sourceMappingURL=users.js.map