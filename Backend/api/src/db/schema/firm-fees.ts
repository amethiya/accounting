import { date, integer, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { caFirms, companies } from './tenancy.ts';

/**
 * T-5802 - an accounting firm's fees to its clients. Typing/inference only; `0092_firm_client_fees.sql` is the source of
 * truth (CHECKs, composite FKs, the one-live-fee index, forced RLS). Only the `firm-fees` module writes here.
 */
export const firmFeeSettings = pgTable('firm_fee_settings', {
  caFirmId: uuid('ca_firm_id')
    .primaryKey()
    .references(() => caFirms.id, { onDelete: 'restrict' }),
  companyId: uuid('company_id').notNull(),
  itemId: uuid('item_id').notNull(),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const firmClientFees = pgTable('firm_client_fees', {
  id: uuid('id').primaryKey().defaultRandom(),
  caFirmId: uuid('ca_firm_id')
    .notNull()
    .references(() => caFirms.id, { onDelete: 'restrict' }),
  companyId: uuid('company_id').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  frequency: text('frequency').notNull(),
  startMonth: date('start_month').notNull(),
  endMonth: date('end_month'),
  description: text('description'),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const firmFeeBills = pgTable('firm_fee_bills', {
  id: uuid('id').primaryKey().defaultRandom(),
  caFirmId: uuid('ca_firm_id')
    .notNull()
    .references(() => caFirms.id, { onDelete: 'restrict' }),
  clientCompanyId: uuid('client_company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  periodFrom: date('period_from').notNull(),
  periodTo: date('period_to').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  salesDocumentId: uuid('sales_document_id').notNull().unique(),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
