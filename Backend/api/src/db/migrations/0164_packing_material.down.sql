-- Down migration for 0164_packing_material.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0164_packing_material.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700164"
-- Destroys what was entered in these columns and tables; back up first.
-- The enum value 'packing_out' stays: PostgreSQL cannot drop one.
DROP TABLE IF EXISTS item_packing_materials;
