-- Down migration for 0087_online_shops.sql (K15).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0087_online_shops.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700087"
-- Drops every shop document, so those sales leave the GST returns. The monthly entries stay in the books: undo the imports
-- first if they should go too.

DROP TABLE IF EXISTS online_shop_postings;
DROP TABLE IF EXISTS online_shop_document_lines;
DROP TABLE IF EXISTS online_shop_documents;
DROP FUNCTION IF EXISTS online_shop_documents_guard();
DROP TABLE IF EXISTS online_shops;
