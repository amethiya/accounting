import { bigint, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { financialYears } from "./accounting.js";
import { users } from "./identity.js";
import { companies } from "./tenancy.js";
/**
 * T-0801 D14 — gapless document numbering: one row per (company, financial
 * year, series). Typing/inference only; `0011_accounting.sql` is the source
 * of truth (composite FK `(company_id, financial_year_id) -> financial_years`,
 * forced RLS, no DELETE grant).
 */
export const numberSeries = pgTable('number_series', {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
        .notNull()
        .references(() => companies.id, { onDelete: 'restrict' }),
    financialYearId: uuid('financial_year_id')
        .notNull()
        .references(() => financialYears.id),
    seriesKey: text('series_key').notNull(),
    prefix: text('prefix').notNull(),
    nextValue: bigint('next_value', { mode: 'bigint' }).notNull().default(1n),
    padWidth: smallint('pad_width').notNull().default(5),
    /** T-0902: the FY's first number; editable only while nothing is issued (`next_value = start_value`). */
    startValue: bigint('start_value', { mode: 'bigint' }).notNull().default(1n),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    uniqueIndex('number_series_company_fy_key_key').on(table.companyId, table.financialYearId, table.seriesKey),
    // lower(prefix) unique per (company, FY): in 0018_number_series_settings.sql
]);
/** T-0902 D1: what each new FY's series row starts with. `0018_number_series_settings.sql` is the source of truth. */
export const companySeriesTemplates = pgTable('company_series_templates', {
    companyId: uuid('company_id')
        .notNull()
        .references(() => companies.id, { onDelete: 'restrict' }),
    seriesKey: text('series_key').notNull(),
    prefix: text('prefix').notNull(),
    padWidth: smallint('pad_width').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id),
}, (table) => [primaryKey({ columns: [table.companyId, table.seriesKey] })]);
//# sourceMappingURL=numbering.js.map