-- Down migration for 0069_partner_client_billing.sql (M43).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0069_partner_client_billing.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = <this entry's `when` in _journal.json>"
-- The sales invoices themselves stay in the books; only the link to the bill is removed.
DROP TABLE billing_fee_invoices;
ALTER TABLE billing_settings DROP COLUMN house_company_id;
