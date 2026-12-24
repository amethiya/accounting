-- Down migration for 0092_firm_client_fees.sql. Drops every client fee and the link to its invoices; the invoices stay. Run by hand:
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0092_firm_client_fees.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700092"
DROP TABLE firm_fee_bills;
DROP TABLE firm_client_fees;
DROP TABLE firm_fee_settings;
