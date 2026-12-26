-- Down migration for 0150_party_details.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700150"
DROP TRIGGER IF EXISTS supplier_msme_udyam_to_party ON supplier_msme;
DROP TRIGGER IF EXISTS parties_udyam_to_msme ON parties;
DROP FUNCTION IF EXISTS msme_udyam_to_party();
DROP FUNCTION IF EXISTS party_udyam_to_msme();
ALTER TABLE ledgers DROP COLUMN IF EXISTS alias;
ALTER TABLE parties DROP COLUMN IF EXISTS alias, DROP COLUMN IF EXISTS uin, DROP COLUMN IF EXISTS cin, DROP COLUMN IF EXISTS udyam_number,
  DROP COLUMN IF EXISTS bank_name, DROP COLUMN IF EXISTS bank_account_number, DROP COLUMN IF EXISTS bank_ifsc;
