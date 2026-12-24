-- Down migration for 0113_gst_40_rate.sql. A rate that an item or a bill already uses stays.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700113"
SELECT set_config('app.scope_type', 'platform', false);
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM tax_rates WHERE is_system AND name = 'GST 40%' LOOP
    BEGIN
      DELETE FROM tax_rates WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
  END LOOP;
END $$;
SELECT set_config('app.scope_type', '', false);
