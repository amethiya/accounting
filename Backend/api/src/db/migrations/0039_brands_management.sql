-- 0039_brands_management (T-2301, M27, build step 23): brands become manageable through the API.
--
--   * a brand may exist unassigned (partner_id NULL and not the platform default)
--   * status (active/archived), support/email/PDF profile columns, Powered-by flag, logo/favicon upload keys
--   * partner-scoped RLS update: a partner admin updates only the row of their own partner
--   * DELETE stays revoked (archive instead)
--
-- Reversible: see 0039_brands_management.down.sql.

ALTER TABLE brands DROP CONSTRAINT brands_check;
--> statement-breakpoint
ALTER TABLE brands ADD CONSTRAINT brands_default_unassigned_check CHECK (NOT (is_platform_default AND partner_id IS NOT NULL));
--> statement-breakpoint

ALTER TABLE brands
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  ADD COLUMN support_email text CHECK (char_length(support_email) <= 254),
  ADD COLUMN support_phone text CHECK (char_length(support_phone) <= 30),
  ADD COLUMN support_url text CHECK (char_length(support_url) <= 300),
  ADD COLUMN email_sender_name text CHECK (char_length(email_sender_name) BETWEEN 1 AND 100),
  ADD COLUMN email_footer text CHECK (char_length(email_footer) <= 1000),
  ADD COLUMN pdf_footer text CHECK (char_length(pdf_footer) <= 300),
  ADD COLUMN show_powered_by boolean NOT NULL DEFAULT false,
  ADD COLUMN logo_source_path text,
  ADD COLUMN logo_file_key text,
  ADD COLUMN logo_content_type text,
  ADD COLUMN logo_sha256 char(64),
  ADD COLUMN favicon_file_key text,
  ADD COLUMN favicon_content_type text,
  ADD COLUMN favicon_sha256 char(64),
  ADD COLUMN created_by uuid REFERENCES users(id),
  ADD COLUMN updated_by uuid REFERENCES users(id);
--> statement-breakpoint

ALTER TABLE brands ADD CONSTRAINT brands_archived_unassigned_check CHECK (status = 'active' OR (partner_id IS NULL AND NOT is_platform_default));
--> statement-breakpoint

CREATE INDEX brands_status_idx ON brands (status);
--> statement-breakpoint

-- Existing rows get a sender name equal to their product name.
UPDATE brands SET email_sender_name = left(name, 100) WHERE email_sender_name IS NULL;
--> statement-breakpoint

DROP POLICY brands_update ON brands;
--> statement-breakpoint
CREATE POLICY brands_update ON brands FOR UPDATE
  USING (
    app_is_platform_scope()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner() AND current_setting('app.scope_type', true) = 'partner')
  )
  WITH CHECK (
    app_is_platform_scope()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner() AND current_setting('app.scope_type', true) = 'partner')
  );
