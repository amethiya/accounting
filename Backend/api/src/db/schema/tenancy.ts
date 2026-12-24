import { relations } from 'drizzle-orm';
import { char, index, pgTable, text, timestamp, uniqueIndex, uuid, smallint } from 'drizzle-orm/pg-core';

import { companyEntityType, engagementStatus, tenantStatus } from './enums.ts';
import { users } from './identity.ts';

/**
 * The tenancy tree: a white-label partner may own CA firms and companies; a CA
 * firm serves many companies; a company is where books are actually kept.
 *
 * Every one of these tables carries the column row-level security keys off, and
 * every business table added later must carry `company_id` for the same reason
 * (HANDOFF §9.8).
 */

export const partners = pgTable(
  'partners',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** Used to resolve the brand by domain later (HANDOFF §7.2). */
    slug: text('slug').notNull(),
    status: tenantStatus('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('partners_slug_key').on(table.slug)],
);

export const caFirms = pgTable(
  'ca_firms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    registrationNumber: text('registration_number'),
    status: tenantStatus('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ca_firms_partner_id_idx').on(table.partnerId)],
);

export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'restrict' }),
    caFirmId: uuid('ca_firm_id').references(() => caFirms.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    legalName: text('legal_name'),
    /** GST identity. Nullable until the PRD's company master is implemented in Phase 3. */
    gstin: text('gstin'),
    pan: text('pan'),
    /** Two-digit state code, which drives place-of-supply in the Phase 5 tax engine. */
    stateCode: text('state_code'),
    /** Indian financial years start in April by default; kept configurable. */
    financialYearStartMonth: smallint('financial_year_start_month').notNull().default(4),
    /** T-0704 — PRD §4.1 profile. All nullable; the profile PUT enforces what is required. */
    addressLine1: text('address_line1'),
    addressLine2: text('address_line2'),
    city: text('city'),
    pincode: text('pincode'),
    phone: text('phone'),
    email: text('email'),
    /** INR only in v1 (CHECK in the migration). */
    currency: char('currency', { length: 3 }).notNull().default('INR'),
    entityType: companyEntityType('entity_type'),
    logoFileKey: text('logo_file_key'),
    logoContentType: text('logo_content_type'),
    logoSha256: char('logo_sha256', { length: 64 }),
    logoUpdatedAt: timestamp('logo_updated_at', { withTimezone: true }),
    status: tenantStatus('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('companies_partner_id_idx').on(table.partnerId),
    index('companies_ca_firm_id_idx').on(table.caFirmId),
  ],
);

/**
 * Which companies a CA firm is engaged to work on — an engagement with a
 * lifecycle (T-0601). `partnerId` is the firm's partner, denormalised (and
 * kept consistent by a composite FK, migration 0009) so this table's RLS
 * policy needs no cross-table read.
 */
export const caFirmClients = pgTable(
  'ca_firm_clients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caFirmId: uuid('ca_firm_id')
      .notNull()
      .references(() => caFirms.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
    status: engagementStatus('status').notNull().default('active'),
    statusChangedAt: timestamp('status_changed_at', { withTimezone: true }),
    statusChangedBy: uuid('status_changed_by').references(() => users.id),
    createdBy: uuid('created_by').references(() => users.id),
    partnerId: uuid('partner_id').notNull(),
    /** How big this customer is to the firm: small, medium or large. */
    size: text('size'),
  },
  (table) => [
    uniqueIndex('ca_firm_clients_id_firm_company_key').on(table.id, table.caFirmId, table.companyId),
    uniqueIndex('ca_firm_clients_firm_company_key').on(table.caFirmId, table.companyId),
    index('ca_firm_clients_company_id_idx').on(table.companyId),
  ],
);

/** Which firm users are assigned to which engagement (T-0601). Inert once the engagement is not active. */
export const caFirmClientStaff = pgTable(
  'ca_firm_client_staff',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    engagementId: uuid('engagement_id').notNull(),
    caFirmId: uuid('ca_firm_id').notNull(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by').references(() => users.id),
  },
  (table) => [
    uniqueIndex('ca_firm_client_staff_engagement_user_key').on(table.engagementId, table.userId),
    index('ca_firm_client_staff_user_company_idx').on(table.userId, table.companyId),
  ],
);

export const partnersRelations = relations(partners, ({ many }) => ({
  caFirms: many(caFirms),
  companies: many(companies),
}));

export const companiesRelations = relations(companies, ({ one }) => ({
  partner: one(partners, { fields: [companies.partnerId], references: [partners.id] }),
  caFirm: one(caFirms, { fields: [companies.caFirmId], references: [caFirms.id] }),
}));
