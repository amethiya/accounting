import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';

/** T-5002: demo requests from the public website. Platform data: no company_id; RLS lets anyone insert, only platform scope read. */
export const websiteLeads = pgTable(
  'website_leads',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    organisation: text('organisation'),
    audience: text('audience').notNull(),
    message: text('message'),
    locale: text('locale').notNull().default('en'),
    consentVersion: text('consent_version').notNull(),
    consentAt: timestamp('consent_at', { withTimezone: true }).notNull().defaultNow(),
    referralCode: text('referral_code'),
    status: text('status').notNull().default('new'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id),
  },
  (t) => [index('website_leads_status_created_idx').on(t.status, t.createdAt.desc()), index('website_leads_created_idx').on(t.createdAt.desc())],
);
