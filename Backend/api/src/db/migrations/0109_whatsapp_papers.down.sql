-- Down migration for 0109_whatsapp_papers.sql. Papers that came by WhatsApp stay; only where they came from is lost.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700080"
DROP TABLE IF EXISTS whatsapp_messages;
ALTER TABLE customer_uploads DROP COLUMN IF EXISTS source;
