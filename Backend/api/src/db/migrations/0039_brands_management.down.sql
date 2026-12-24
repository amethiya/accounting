-- Down migration for 0039_brands_management.sql (T-2301).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0039_brands_management.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700039"
-- Runs in one transaction: it fails loudly and changes nothing (restored CHECK) if an unassigned non-default brand exists: assign or delete those rows by hand first
-- (e.g. UPDATE the brand to a partner, or DELETE FROM brands WHERE partner_id IS NULL AND NOT is_platform_default as owner).
-- Uploaded logo/favicon keys, the profile columns and status are dropped. Never edit this file or 0039 once applied.

BEGIN;
--> statement-breakpoint
DROP POLICY brands_update ON brands;
--> statement-breakpoint
CREATE POLICY brands_update ON brands FOR UPDATE USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
DROP INDEX brands_status_idx;
--> statement-breakpoint
ALTER TABLE brands DROP CONSTRAINT brands_archived_unassigned_check;
--> statement-breakpoint
ALTER TABLE brands DROP CONSTRAINT brands_default_unassigned_check;
--> statement-breakpoint
ALTER TABLE brands
  DROP COLUMN status, DROP COLUMN support_email, DROP COLUMN support_phone, DROP COLUMN support_url,
  DROP COLUMN email_sender_name, DROP COLUMN email_footer, DROP COLUMN pdf_footer, DROP COLUMN show_powered_by,
  DROP COLUMN logo_source_path, DROP COLUMN logo_file_key, DROP COLUMN logo_content_type, DROP COLUMN logo_sha256,
  DROP COLUMN favicon_file_key, DROP COLUMN favicon_content_type, DROP COLUMN favicon_sha256,
  DROP COLUMN created_by, DROP COLUMN updated_by;
--> statement-breakpoint
ALTER TABLE brands ADD CONSTRAINT brands_check CHECK (is_platform_default = (partner_id IS NULL));
--> statement-breakpoint
COMMIT;
