-- Down migration for 0070_practice_statement_reads.sql (T-2621).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0070_practice_statement_reads.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = <this entry's `when` in _journal.json>"
DROP POLICY bank_accounts_firm_select ON bank_accounts;
DROP POLICY statement_uploads_firm_select ON statement_uploads;
