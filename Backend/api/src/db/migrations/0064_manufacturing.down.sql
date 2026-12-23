-- Down migration for 0064_manufacturing.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0064_manufacturing.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700064"
-- Destroys the data in these tables; back up first.

-- The two stock_movement_kind values added here cannot be dropped in PostgreSQL and stay in place.
DROP TABLE IF EXISTS production_move_lines;
DROP TABLE IF EXISTS production_moves;
DROP TABLE IF EXISTS work_order_materials;
DROP TABLE IF EXISTS work_orders;
DROP TABLE IF EXISTS recipe_lines;
DROP TABLE IF EXISTS recipes;
