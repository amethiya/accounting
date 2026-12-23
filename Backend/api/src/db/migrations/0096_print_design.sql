-- 0096_print_design: the invoice designer.
--
--   * company_settings.print_design: layout, colour, text size and which optional parts are printed, as
--     `printDesign` (packages/shared). NULL = the design the app shipped with. Read through the shared schema.
--
-- Reversible: see 0096_print_design.down.sql.
ALTER TABLE company_settings ADD COLUMN print_design jsonb CHECK (print_design IS NULL OR (jsonb_typeof(print_design) = 'object' AND pg_column_size(print_design) <= 4096));
