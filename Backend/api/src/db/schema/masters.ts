import { relations, sql } from 'drizzle-orm';
import { type AnyPgColumn, boolean, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { drCr, hsnKind, itemType, ledgerNature, masterStatus, partyType } from './enums.ts';
import { companies } from './tenancy.ts';

/**
 * T-0301 — the eight company-scoped reference-data tables every
 * transactional module reads instead of duplicating (HANDOFF §3.1: only
 * `accounting` writes `vouchers`/`voucher_lines`, and a voucher line
 * references a `ledger_id` here).
 *
 * This file exists for Drizzle's typing/inference only — migration
 * `0006_masters.sql` is hand-written (the RLS policies and functional
 * `lower(name)` unique indexes are not something `drizzle-kit generate`
 * produces), matching the same convention `0001_rls_and_audit_guards.sql`,
 * `0004_ca_firm_scope.sql` and `0005_ca_firm_writecheck_scopetype.sql`
 * already established. Keep the column shapes below in exact sync with
 * that migration; nothing here should ever be fed to `drizzle-kit
 * generate` and applied directly.
 *
 * Every table repeats the same five bookkeeping columns; there is no
 * shared base-table helper because Drizzle's `pgTable` doesn't compose that
 * way — repetition here is copy visible at each definition, not indirection
 * a reader has to chase.
 */

// ------------------------------------------------------------ ledger_groups

export const ledgerGroups = pgTable(
  'ledger_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    /** Unlimited nesting. Same table, `ON DELETE RESTRICT` — a group with children cannot be removed underneath them. */
    parentId: uuid('parent_id').references((): AnyPgColumn => ledgerGroups.id, { onDelete: 'restrict' }),
    nature: ledgerNature('nature').notNull(),
    /** T-0801 D11: stable identity of a system group (names can be edited). Null for user-created groups. */
    systemKey: text('system_key'),
  },
  (table) => [
    uniqueIndex('ledger_groups_company_system_key')
      .on(table.companyId, table.systemKey)
      .where(sql`${table.systemKey} is not null`),
    uniqueIndex('ledger_groups_company_name_key').on(table.companyId, sql`lower(${table.name})`),
    index('ledger_groups_company_parent_idx').on(table.companyId, table.parentId),
  ],
);

// ------------------------------------------------------------------ ledgers

export const ledgers = pgTable(
  'ledgers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    /** Optional user-facing account code. */
    code: text('code'),
    groupId: uuid('group_id')
      .notNull()
      .references(() => ledgerGroups.id, { onDelete: 'restrict' }),
    /** Stored, never interpreted here — T-0302 decides how it posts (HANDOFF §3.1 scope split). */
    openingBalance: numeric('opening_balance', { precision: 18, scale: 2 }).notNull().default('0'),
    openingDrCr: drCr('opening_dr_cr').notNull().default('dr'),
    /** T-1705: an expense ledger whose charge needs no cash (depreciation); the cash flow adds it back. */
    isNonCashExpense: boolean('is_non_cash_expense').notNull().default(false),
    alias: text('alias'),
  },
  (table) => [
    uniqueIndex('ledgers_company_name_key').on(table.companyId, sql`lower(${table.name})`),
    uniqueIndex('ledgers_company_code_key')
      .on(table.companyId, sql`lower(${table.code})`)
      .where(sql`${table.code} is not null`),
    index('ledgers_company_group_idx').on(table.companyId, table.groupId),
  ],
);

// --------------------------------------------------------------- tax_rates

export const taxRates = pgTable(
  'tax_rates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    /** Total notified GST percentage. Never hard-coded in application code (HANDOFF §9.5) — this table is the editable source. */
    rate: numeric('rate', { precision: 18, scale: 4 }).notNull(),
    cessRate: numeric('cess_rate', { precision: 18, scale: 4 }).notNull().default('0'),
  },
  (table) => [
    uniqueIndex('tax_rates_company_name_key').on(table.companyId, sql`lower(${table.name})`),
    index('tax_rates_company_rate_idx').on(table.companyId, table.rate),
  ],
);

// ------------------------------------------------------------------ parties

export const parties = pgTable(
  'parties',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    partyType: partyType('party_type').notNull().default('customer'),
    legalName: text('legal_name'),
    gstin: text('gstin'),
    pan: text('pan'),
    /** Place of supply. Required — PRD §4.2. */
    stateCode: text('state_code').notNull(),
    phone: text('phone'),
    email: text('email'),
    /**
     * Not a PRD §4.2 field — added for the branded GST invoice PDF (§4.3),
     * which cannot render without a billing address. Nullable, so nothing
     * required by this ticket is required by the PRD. See open question #35.
     */
    addressLine1: text('address_line1'),
    addressLine2: text('address_line2'),
    city: text('city'),
    pincode: text('pincode'),
    /**
     * No `opening_balance`/`opening_dr_cr` columns here — removed
     * 2026-08-27 (architect decision, T-0301 addendum). The party's control
     * ledger (`ledgerId`, below -> `ledgers.opening_balance`/`opening_dr_cr`)
     * is the single source of truth; two places to store one number is how
     * they disagree. `masters.parties.repository.ts` reads the value via a
     * `LEFT JOIN ledgers` on `ledgerId`.
     */
    creditDays: integer('credit_days'),
    /** T-1301 D10: optional credit limit (Q-ACC-08 A). Masters stores it; sales warns with it, never blocks. */
    creditLimit: numeric('credit_limit', { precision: 18, scale: 2 }),
    alias: text('alias'),
    uin: text('uin'),
    cin: text('cin'),
    udyamNumber: text('udyam_number'),
    bankName: text('bank_name'),
    bankAccountNumber: text('bank_account_number'),
    bankIfsc: text('bank_ifsc'),
    /** The 1:1 control-ledger link is one-directional (here only) so the two can never disagree. */
    ledgerId: uuid('ledger_id').references(() => ledgers.id, { onDelete: 'restrict' }),
  },
  (table) => [
    uniqueIndex('parties_company_name_key').on(table.companyId, sql`lower(${table.name})`),
    uniqueIndex('parties_ledger_id_key').on(table.ledgerId).where(sql`${table.ledgerId} is not null`),
    index('parties_company_type_idx').on(table.companyId, table.partyType),
    index('parties_company_gstin_idx').on(table.companyId, table.gstin).where(sql`${table.gstin} is not null`),
  ],
);

// --------------------------------------------------------------------- items

export const items = pgTable(
  'items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    /** SKU. */
    code: text('code'),
    itemType: itemType('item_type').notNull().default('goods'),
    /** Free text, ≤12 chars, trimmed/upper-cased at the service layer. Not a GST-notified UQC yet — open question #36. */
    unit: text('unit').notNull(),
    /** Plain text, not a FK — a company's HSN library is always incomplete (T-0301). Carries a SAC too when `itemType = 'service'`. */
    hsnCode: text('hsn_code'),
    /**
     * A foreign key, never a denormalised number (HANDOFF §9.5) — a rate
     * hard-coded here would drift from `tax_rates` the moment a notification
     * changes a slab. T-0303/T-0304 must SNAPSHOT the resolved rate onto the
     * voucher/invoice line at posting time; a historical document must never
     * re-read a rate that has since changed.
     */
    taxRateId: uuid('tax_rate_id').references(() => taxRates.id, { onDelete: 'restrict' }),
    /** Per-unit rate, NOT an amount — NUMERIC(18,4), not (18,2). See the ticket's data-changes note on why this is the one deliberate exception. */
    saleRate: numeric('sale_rate', { precision: 18, scale: 4 }).notNull().default('0'),
    purchaseRate: numeric('purchase_rate', { precision: 18, scale: 4 }).notNull().default('0'),
    openingStock: numeric('opening_stock', { precision: 18, scale: 4 }).notNull().default('0'),
    /** Not read anywhere in this module — Phase 7 valuation reads it. */
    openingStockRate: numeric('opening_stock_rate', { precision: 18, scale: 4 }).notNull().default('0'),
    reorderLevel: numeric('reorder_level', { precision: 18, scale: 4 }).notNull().default('0'),
    /** `none`, `batch` or `serial`: how the units of this item are told apart in stock. */
    tracking: text('tracking').notNull().default('none'),
    tracksExpiry: boolean('tracks_expiry').notNull().default(false),
    // T-6601 to T-6604; `0160_item_details.sql` is the source of truth, checks and the unique barcode indexes included.
    alias: text('alias'),
    barcode: text('barcode'),
    description: text('description'),
    groupId: uuid('group_id'),
    categoryId: uuid('category_id'),
    maxStock: numeric('max_stock', { precision: 18, scale: 4 }).notNull().default('0'),
    altUnit: text('alt_unit'),
    altUnitFactor: numeric('alt_unit_factor', { precision: 18, scale: 6 }),
    altBarcode: text('alt_barcode'),
    schemeBuyQuantity: numeric('scheme_buy_quantity', { precision: 18, scale: 4 }),
    schemeFreeQuantity: numeric('scheme_free_quantity', { precision: 18, scale: 4 }),
  },
  (table) => [
    uniqueIndex('items_company_name_key').on(table.companyId, sql`lower(${table.name})`),
    uniqueIndex('items_company_code_key')
      .on(table.companyId, sql`lower(${table.code})`)
      .where(sql`${table.code} is not null`),
    index('items_company_hsn_idx').on(table.companyId, table.hsnCode).where(sql`${table.hsnCode} is not null`),
    index('items_company_type_idx').on(table.companyId, table.itemType),
  ],
);

// ------------------------------------------------------------ bank_accounts

export const bankAccounts = pgTable(
  'bank_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /** Display name. */
    name: text('name').notNull(),
    bankName: text('bank_name'),
    accountNumber: text('account_number').notNull(),
    ifsc: text('ifsc').notNull(),
    branch: text('branch'),
    /** No `opening_balance` column here — the linked bank ledger carries it; two places to store one number is how they disagree. */
    ledgerId: uuid('ledger_id').references(() => ledgers.id, { onDelete: 'restrict' }),
  },
  (table) => [
    uniqueIndex('bank_accounts_company_acct_ifsc_key').on(table.companyId, table.accountNumber, table.ifsc),
    uniqueIndex('bank_accounts_ledger_id_key').on(table.ledgerId).where(sql`${table.ledgerId} is not null`),
  ],
);

// --------------------------------------------------------------- hsn_codes

export const hsnCodes = pgTable(
  'hsn_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    code: text('code').notNull(),
    kind: hsnKind('kind').notNull().default('hsn'),
    description: text('description').notNull(),
    defaultTaxRateId: uuid('default_tax_rate_id').references(() => taxRates.id, { onDelete: 'restrict' }),
  },
  (table) => [uniqueIndex('hsn_codes_company_code_key').on(table.companyId, table.code), index('hsn_codes_company_kind_idx').on(table.companyId, table.kind)],
);

// -------------------------------------------------------- expense_categories

/**
 * Flat — no `parent_id`. HANDOFF §6.2's `statement_txns.category_id` /
 * `categorization_rules.category_id` do NOT reference this table today —
 * what they reference is Phase 4's decision (open question #38), because
 * statement categorisation covers receipts as well as payments and cannot
 * resolve to an *expense*-only category table alone. Do not add that FK here.
 */
export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    status: masterStatus('status').notNull().default('active'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    ledgerId: uuid('ledger_id').references(() => ledgers.id, { onDelete: 'restrict' }),
  },
  (table) => [uniqueIndex('expense_categories_company_name_key').on(table.companyId, sql`lower(${table.name})`)],
);

// ------------------------------------------------------------------ relations

export const ledgerGroupsRelations = relations(ledgerGroups, ({ one, many }) => ({
  parent: one(ledgerGroups, { fields: [ledgerGroups.parentId], references: [ledgerGroups.id] }),
  ledgers: many(ledgers),
}));

export const ledgersRelations = relations(ledgers, ({ one, many }) => ({
  group: one(ledgerGroups, { fields: [ledgers.groupId], references: [ledgerGroups.id] }),
  party: one(parties, { fields: [ledgers.id], references: [parties.ledgerId] }),
  bankAccount: one(bankAccounts, { fields: [ledgers.id], references: [bankAccounts.ledgerId] }),
  expenseCategories: many(expenseCategories),
}));

export const taxRatesRelations = relations(taxRates, ({ many }) => ({
  items: many(items),
  hsnCodes: many(hsnCodes),
}));

export const partiesRelations = relations(parties, ({ one }) => ({
  ledger: one(ledgers, { fields: [parties.ledgerId], references: [ledgers.id] }),
}));

export const itemsRelations = relations(items, ({ one }) => ({
  taxRate: one(taxRates, { fields: [items.taxRateId], references: [taxRates.id] }),
}));

export const bankAccountsRelations = relations(bankAccounts, ({ one }) => ({
  ledger: one(ledgers, { fields: [bankAccounts.ledgerId], references: [ledgers.id] }),
}));

export const hsnCodesRelations = relations(hsnCodes, ({ one }) => ({
  defaultTaxRate: one(taxRates, { fields: [hsnCodes.defaultTaxRateId], references: [taxRates.id] }),
}));

export const expenseCategoriesRelations = relations(expenseCategories, ({ one }) => ({
  ledger: one(ledgers, { fields: [expenseCategories.ledgerId], references: [ledgers.id] }),
}));
