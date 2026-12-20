import { relations } from 'drizzle-orm';
import { boolean, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { permissionAction, scopeType } from './enums.ts';
import { users } from './identity.ts';
import { partners } from './tenancy.ts';

/**
 * RBAC (HANDOFF §5). Built before any business module, because every route in
 * the system is gated by it and retrofitting authorisation never goes well.
 *
 * Enforcement is fail-closed: a route that declares no permission is denied.
 */

/** `<module>.<action>`, e.g. `sales.create`. Seeded exhaustively — see db/seeds. */
export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    module: text('module').notNull(),
    action: permissionAction('action').notNull(),
    description: text('description'),
  },
  (table) => [
    uniqueIndex('permissions_key_key').on(table.key),
    index('permissions_module_idx').on(table.module),
  ],
);

/**
 * The 16 system roles are seeded with `is_system = true`: clonable, not editable.
 * A partner may later own custom roles, which is why `partner_id` exists.
 */
export const roles = pgTable(
  'roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    scopeType: scopeType('scope_type').notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'cascade' }),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    /** A slug is unique per owner; system roles (partner_id null) share one namespace. */
    uniqueIndex('roles_slug_partner_key').on(table.slug, table.partnerId),
    index('roles_scope_type_idx').on(table.scopeType),
  ],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.roleId, table.permissionId] }),
    index('role_permissions_permission_id_idx').on(table.permissionId),
  ],
);

/**
 * A user holds a role within a scope. The same person can be an Accountant in
 * one company and an Auditor in another, so effective permissions are always
 * resolved per scope, never globally.
 *
 * `scope_id` is null only for platform-scoped roles.
 */
export const userRoleAssignments = pgTable(
  'user_role_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    scopeType: scopeType('scope_type').notNull(),
    scopeId: uuid('scope_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    uniqueIndex('user_role_assignments_unique').on(
      table.userId,
      table.roleId,
      table.scopeType,
      table.scopeId,
    ),
    index('user_role_assignments_user_scope_idx').on(table.userId, table.scopeType, table.scopeId),
  ],
);

export const rolesRelations = relations(roles, ({ many }) => ({
  permissions: many(rolePermissions),
  assignments: many(userRoleAssignments),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, { fields: [rolePermissions.roleId], references: [roles.id] }),
  permission: one(permissions, {
    fields: [rolePermissions.permissionId],
    references: [permissions.id],
  }),
}));
