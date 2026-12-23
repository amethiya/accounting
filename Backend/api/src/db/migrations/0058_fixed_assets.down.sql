-- Down migration for 0058_fixed_assets.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0058_fixed_assets.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700058"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS asset_tax_openings;
DROP TABLE IF EXISTS depreciation_entries;
DROP TABLE IF EXISTS fixed_assets;
DROP TABLE IF EXISTS depreciation_runs;
DROP TABLE IF EXISTS asset_categories;
DROP TABLE IF EXISTS asset_category_templates;
DROP TABLE IF EXISTS module_counters;
