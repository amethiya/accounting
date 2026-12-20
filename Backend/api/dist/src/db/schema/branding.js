import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { partners } from "./tenancy.js";
/**
 * T-1307 / T-2301 — brand tokens per partner (and the platform default), plus the non-visual profile. Typing/inference
 * only; `0024_brands.sql` and `0039_brands_management.sql` are the source of truth (CHECKs, partial unique index,
 * forced RLS, no DELETE grant). Never feed this file to `drizzle-kit generate` for application.
 */
export const brands = pgTable('brands', {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
        .unique()
        .references(() => partners.id, { onDelete: 'restrict' }),
    isPlatformDefault: boolean('is_platform_default').notNull().default(false),
    name: text('name').notNull(),
    brand: jsonb('brand').notNull(),
    version: integer('version').notNull().default(1),
    status: text('status').notNull().default('active'),
    supportEmail: text('support_email'),
    supportPhone: text('support_phone'),
    supportUrl: text('support_url'),
    emailSenderName: text('email_sender_name'),
    emailFooter: text('email_footer'),
    pdfFooter: text('pdf_footer'),
    showPoweredBy: boolean('show_powered_by').notNull().default(false),
    logoSourcePath: text('logo_source_path'),
    logoFileKey: text('logo_file_key'),
    logoContentType: text('logo_content_type'),
    logoSha256: text('logo_sha256'),
    faviconFileKey: text('favicon_file_key'),
    faviconContentType: text('favicon_content_type'),
    faviconSha256: text('favicon_sha256'),
    createdBy: uuid('created_by'),
    updatedBy: uuid('updated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
//# sourceMappingURL=branding.js.map