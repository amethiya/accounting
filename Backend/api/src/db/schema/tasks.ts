import { boolean, date, integer, pgTable, primaryKey, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { caFirms } from './tenancy.ts';

/**
 * T-2601 / T-2602 - an accounting firm's own work (M19). Typing/inference only; `0047_firm_tasks.sql` is the source of truth
 * (CHECKs, composite FKs, partial indexes, forced RLS). Only the `tasks` module writes here.
 */
export const firmTaskRules = pgTable('firm_task_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  caFirmId: uuid('ca_firm_id')
    .notNull()
    .references(() => caFirms.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  notes: text('notes'),
  priority: text('priority').notNull(),
  frequency: text('frequency').notNull(),
  dueDay: smallint('due_day').notNull(),
  dueMonthOffset: smallint('due_month_offset').notNull(),
  leadDays: smallint('lead_days').notNull(),
  appliesTo: text('applies_to').notNull(),
  assignTo: text('assign_to').notNull(),
  assigneeId: uuid('assignee_id').references(() => users.id),
  active: boolean('active').notNull().default(true),
  coveredFrom: date('covered_from').notNull(),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const firmTaskRuleClients = pgTable(
  'firm_task_rule_clients',
  { ruleId: uuid('rule_id').notNull(), caFirmId: uuid('ca_firm_id').notNull(), companyId: uuid('company_id').notNull() },
  (t) => [primaryKey({ columns: [t.ruleId, t.companyId] })],
);

export const firmTasks = pgTable(
  'firm_tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caFirmId: uuid('ca_firm_id')
      .notNull()
      .references(() => caFirms.id, { onDelete: 'restrict' }),
    seq: integer('seq').notNull(),
    companyId: uuid('company_id'),
    title: text('title').notNull(),
    notes: text('notes'),
    status: text('status').notNull().default('pending'),
    priority: text('priority').notNull().default('normal'),
    dueOn: date('due_on'),
    assigneeId: uuid('assignee_id').references(() => users.id),
    ruleId: uuid('rule_id'),
    periodFrequency: text('period_frequency'),
    periodStart: date('period_start'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    completedBy: uuid('completed_by').references(() => users.id),
    version: integer('version').notNull().default(1),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by').references(() => users.id),
  },
  (t) => [unique('firm_tasks_firm_seq').on(t.caFirmId, t.seq), unique('firm_tasks_rule_period').on(t.ruleId, t.companyId, t.periodStart)],
);

/** T-5804 - `0094_firm_task_steps_comments.sql` is the source of truth. */
export const firmTaskSteps = pgTable('firm_task_steps', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull(),
  caFirmId: uuid('ca_firm_id').notNull(),
  position: integer('position').notNull(),
  title: text('title').notNull(),
  doneAt: timestamp('done_at', { withTimezone: true }),
  doneBy: uuid('done_by').references(() => users.id),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const firmTaskComments = pgTable('firm_task_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull(),
  caFirmId: uuid('ca_firm_id').notNull(),
  body: text('body').notNull(),
  authorId: uuid('author_id')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletedBy: uuid('deleted_by').references(() => users.id),
});
