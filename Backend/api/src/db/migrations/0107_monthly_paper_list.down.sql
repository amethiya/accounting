-- Down migration for 0107_monthly_paper_list.sql. What customers said about each month is lost; their papers stay.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700078"
DROP INDEX IF EXISTS customer_uploads_month_idx;
DROP TABLE IF EXISTS paper_months;
DROP TABLE IF EXISTS company_paper_lists;
DROP TABLE IF EXISTS firm_paper_lists;
