import { boolean, char, date, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { companies, partners } from './tenancy.ts';

/**
 * T-2201 (M26): plans, subscriptions, bills and usage. Typing/inference only; `0044_plans_and_billing.sql` is the source
 * of truth (CHECKs, partial unique indexes, forced RLS, the billing_* functions). Never feed this file to
 * `drizzle-kit generate` for application.
 */
const stamps = {
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const plans = pgTable('plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerType: text('owner_type').notNull(),
  ownerId: uuid('owner_id').references(() => partners.id),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  audience: text('audience').notNull(),
  billingCycle: text('billing_cycle').notNull(),
  basePrice: numeric('base_price', { precision: 18, scale: 2 }).notNull().default('0'),
  pricePerClient: numeric('price_per_client', { precision: 18, scale: 2 }).notNull().default('0'),
  currency: char('currency', { length: 3 }).notNull().default('INR'),
  trialDays: integer('trial_days').notNull().default(14),
  isPublic: boolean('is_public').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  status: text('status').notNull().default('draft'),
  ...stamps,
});

export const planEntitlements = pgTable(
  'plan_entitlements',
  {
    planId: uuid('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    kind: text('kind').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    limitValue: numeric('limit_value', { precision: 18, scale: 0 }),
  },
  (table) => [primaryKey({ columns: [table.planId, table.key] })],
);

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  issuerType: text('issuer_type').notNull(),
  issuerId: uuid('issuer_id').references(() => partners.id),
  subjectType: text('subject_type').notNull(),
  partnerId: uuid('partner_id').references(() => partners.id),
  companyId: uuid('company_id').references(() => companies.id),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id),
  nextPlanId: uuid('next_plan_id').references(() => plans.id),
  status: text('status').notNull(),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  anchorDate: date('anchor_date'),
  periodIndex: integer('period_index').notNull().default(0),
  currentPeriodStart: date('current_period_start'),
  currentPeriodEnd: date('current_period_end'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  ...stamps,
});

export const billingInvoices = pgTable('billing_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  issuerType: text('issuer_type').notNull(),
  issuerId: uuid('issuer_id').references(() => partners.id),
  number: text('number').notNull(),
  subscriptionId: uuid('subscription_id')
    .notNull()
    .references(() => subscriptions.id),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('open'),
  issuedOn: date('issued_on').notNull(),
  dueOn: date('due_on').notNull(),
  periodStart: date('period_start'),
  periodEnd: date('period_end'),
  subtotal: numeric('subtotal', { precision: 18, scale: 2 }).notNull(),
  taxAmount: numeric('tax_amount', { precision: 18, scale: 2 }).notNull(),
  total: numeric('total', { precision: 18, scale: 2 }).notNull(),
  creditApplied: numeric('credit_applied', { precision: 18, scale: 2 }).notNull().default('0'),
  paidOn: date('paid_on'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paymentAttempts = pgTable('payment_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  billingInvoiceId: uuid('billing_invoice_id')
    .notNull()
    .references(() => billingInvoices.id),
  gateway: text('gateway').notNull(),
  gatewayRef: text('gateway_ref').notNull(),
  status: text('status').notNull().default('pending'),
  amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
  payload: jsonb('payload'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** M43: which sales invoice was made for which bill of a partner (`0069_partner_client_billing.sql`). */
export const billingFeeInvoices = pgTable('billing_fee_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  billingInvoiceId: uuid('billing_invoice_id')
    .notNull()
    .references(() => billingInvoices.id),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  salesDocumentId: uuid('sales_document_id').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Refer and earn (`0102_refer_and_earn.sql`). One row of rules; codes, referrals and money off belong to a partner or a company. */
export const referralSettings = pgTable('referral_settings', {
  id: boolean('id').primaryKey().default(true),
  enabled: boolean('enabled').notNull().default(false),
  referrerReward: numeric('referrer_reward', { precision: 18, scale: 2 }).notNull(),
  friendReward: numeric('friend_reward', { precision: 18, scale: 2 }).notNull(),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const referralCodes = pgTable('referral_codes', {
  code: text('code').primaryKey(),
  partnerId: uuid('partner_id').references(() => partners.id),
  companyId: uuid('company_id').references(() => companies.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const referrals = pgTable('referrals', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code')
    .notNull()
    .references(() => referralCodes.code),
  friendPartnerId: uuid('friend_partner_id').references(() => partners.id),
  friendCompanyId: uuid('friend_company_id').references(() => companies.id),
  status: text('status').notNull().default('joined'),
  referrerReward: numeric('referrer_reward', { precision: 18, scale: 2 }).notNull(),
  friendReward: numeric('friend_reward', { precision: 18, scale: 2 }).notNull(),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by'),
  earnedAt: timestamp('earned_at', { withTimezone: true }),
  earnedBillId: uuid('earned_bill_id').references(() => billingInvoices.id),
  declineReason: text('decline_reason'),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const referralCredits = pgTable('referral_credits', {
  id: uuid('id').primaryKey().defaultRandom(),
  partnerId: uuid('partner_id').references(() => partners.id),
  companyId: uuid('company_id').references(() => companies.id),
  kind: text('kind').notNull(),
  amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
  referralId: uuid('referral_id').references(() => referrals.id),
  billingInvoiceId: uuid('billing_invoice_id').references(() => billingInvoices.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
