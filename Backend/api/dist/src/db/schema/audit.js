import { bigserial, index, inet, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { scopeType } from "./enums.js";
import { users } from "./identity.js";
import { companies } from "./tenancy.js";
/**
 * Insert-only audit trail (HANDOFF §9.3).
 *
 * The migration adds database rules that reject UPDATE and DELETE outright, so
 * the guarantee does not depend on every future developer remembering it.
 * Nothing secret goes in here: no tokens, no password hashes, no MFA secrets.
 */
export const auditLog = pgTable('audit_log', {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    /** Null for system-initiated events such as an expiry sweep. */
    /**
     * No referential action: this table is insert-only, so any ON DELETE that
     * rewrites the row (SET NULL, CASCADE) would be rejected by its own guard
     * trigger and would block the delete entirely.
     */
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'no action' }),
    actorIp: inet('actor_ip'),
    /** Correlates an entry with the request that produced it. */
    requestId: text('request_id'),
    scopeType: scopeType('scope_type').notNull(),
    scopeId: uuid('scope_id'),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'no action' }),
    /** Dotted verb, e.g. `auth.login`, `rbac.role.permissions_changed`. */
    action: text('action').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    /** A summary of what changed. Never the values themselves when they are secret. */
    summary: jsonb('summary'),
}, (table) => [
    index('audit_log_company_occurred_idx').on(table.companyId, table.occurredAt),
    index('audit_log_actor_idx').on(table.actorUserId, table.occurredAt),
    index('audit_log_action_idx').on(table.action),
    index('audit_log_occurred_idx').on(table.occurredAt),
    index('audit_log_action_occurred_idx').on(table.action, table.occurredAt),
]);
//# sourceMappingURL=audit.js.map