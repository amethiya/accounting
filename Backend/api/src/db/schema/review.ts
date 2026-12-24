import { boolean, char, date, integer, smallint, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { scopeType } from './enums.ts';
import { users } from './identity.ts';
import { roles } from './rbac.ts';
import { reviewPolicyEnum } from './settings.ts';
import { caFirms, companies } from './tenancy.ts';

/**
 * T-1001 — the review pipeline (M40). Typing/inference only;
 * `0019_review_engine.sql` is the source of truth (composite FKs, CHECKs, the
 * BKR01 state-machine guard, append-only history, forced RLS with the
 * read-only ca_firm branch, queue indexes). Never feed this file to
 * `drizzle-kit generate` for application. Only the `review` module writes here.
 */
export const reviewState = pgEnum('review_state', ['draft', 'submitted', 'returned', 'approved', 'posted', 'discarded', 'voided']);
export const reviewRoute = pgEnum('review_route', ['practice', 'company']);
export const reviewEventKind = pgEnum('review_event_kind', [
  'submitted',
  'withdrawn',
  'review_started',
  'author_edited',
  'reviewer_edited',
  'returned',
  'approved',
  'discarded',
  'voided',
  'level_approved',
]);
export const reviewCommentVisibility = pgEnum('review_comment_visibility', ['shared', 'internal']);
export const reviewCommentKind = pgEnum('review_comment_kind', ['comment', 'rejection']);

export const reviewItems = pgTable('review_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  documentType: text('document_type').notNull(),
  documentId: uuid('document_id').notNull(),
  module: text('module').notNull(),
  state: reviewState('state').notNull(),
  version: integer('version').notNull().default(1),
  policy: reviewPolicyEnum('policy').notNull(),
  policySource: text('policy_source').notNull(),
  route: reviewRoute('route').notNull(),
  caFirmId: uuid('ca_firm_id').references(() => caFirms.id),
  routeFallback: boolean('route_fallback').notNull().default(false),
  submissionCount: integer('submission_count').notNull().default(0),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  submittedBy: uuid('submitted_by').references(() => users.id),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  reviewStartedAt: timestamp('review_started_at', { withTimezone: true }),
  reviewStartedBy: uuid('review_started_by').references(() => users.id),
  decidedBy: uuid('decided_by').references(() => users.id),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
  description: text('description'),
  counterpartyName: text('counterparty_name'),
  documentDate: date('document_date').notNull(),
  amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
  documentNumber: text('document_number'),
  voucherId: uuid('voucher_id'),
  voucherNumber: text('voucher_number'),
  warningCodes: text('warning_codes').array().notNull().default([]),
  commentCount: integer('comment_count').notNull().default(0),
  internalCommentCount: integer('internal_comment_count').notNull().default(0),
  approvalRuleName: text('approval_rule_name'),
  approvalChain: jsonb('approval_chain').notNull().default([]),
  approvalsDone: smallint('approvals_done').notNull().default(0),
  approvalUserIds: uuid('approval_user_ids').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviewComments = pgTable('review_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  reviewItemId: uuid('review_item_id').notNull(),
  parentId: uuid('parent_id'),
  kind: reviewCommentKind('kind').notNull().default('comment'),
  visibility: reviewCommentVisibility('visibility').notNull().default('shared'),
  body: text('body').notNull(),
  authorId: uuid('author_id')
    .notNull()
    .references(() => users.id),
  authorViaType: scopeType('author_via_type').notNull(),
  authorViaId: uuid('author_via_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviewEvents = pgTable('review_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  reviewItemId: uuid('review_item_id').notNull(),
  seq: integer('seq').notNull(),
  kind: reviewEventKind('kind').notNull(),
  fromState: reviewState('from_state'),
  toState: reviewState('to_state').notNull(),
  itemVersion: integer('item_version').notNull(),
  actorId: uuid('actor_id')
    .notNull()
    .references(() => users.id),
  actorViaType: scopeType('actor_via_type').notNull(),
  actorViaId: uuid('actor_via_id'),
  commentId: uuid('comment_id'),
  snapshot: jsonb('snapshot'),
  beforeSnapshot: jsonb('before_snapshot'),
  details: jsonb('details').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** T-1004 — one row per successful bulk-approve request: the idempotency record and its stored result. Never updated. */
export const reviewBulkRuns = pgTable(
  'review_bulk_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: char('request_hash', { length: 64 }).notNull(),
    itemCount: integer('item_count').notNull(),
    approvedCount: integer('approved_count').notNull(),
    result: jsonb('result').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('review_bulk_runs_company_key').on(table.companyId, table.idempotencyKey)],
);

/** T-1101 — the practice queue's per-firm SLA threshold (Q-REV-12 A). A firm with no row uses 48 hours. */
export const reviewFirmSettings = pgTable('review_firm_settings', {
  caFirmId: uuid('ca_firm_id')
    .primaryKey()
    .references(() => caFirms.id, { onDelete: 'restrict' }),
  version: integer('version').notNull().default(1),
  slaHours: smallint('sla_hours').notNull().default(48),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id),
});

/** M20 — approval rules (0053_approval_rules.sql is the source of truth). The minimum is inclusive, the maximum exclusive. */
export const approvalRules = pgTable('approval_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  route: reviewRoute('route').notNull(),
  documentType: text('document_type'),
  minAmount: numeric('min_amount', { precision: 18, scale: 2 }).notNull().default('0'),
  maxAmount: numeric('max_amount', { precision: 18, scale: 2 }),
  isActive: boolean('is_active').notNull().default(true),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const approvalRuleSteps = pgTable(
  'approval_rule_steps',
  {
    companyId: uuid('company_id').notNull(),
    ruleId: uuid('rule_id').notNull(),
    level: smallint('level').notNull(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id),
  },
  (table) => [primaryKey({ columns: [table.ruleId, table.level] })],
);
