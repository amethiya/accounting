-- 0113_gst_40_rate: the 40% GST rate, in force since 22 September 2025, for companies made before it joined the default list.
-- New companies get it from TAX_RATE_DEFAULTS. A company that already has a plain 40% rate, under any name, is left alone.
--
-- Reversible: see 0113_gst_40_rate.down.sql.
SELECT set_config('app.scope_type', 'platform', true);
--> statement-breakpoint
INSERT INTO tax_rates (company_id, name, rate, cess_rate, is_system)
SELECT DISTINCT t.company_id, 'GST 40%', 40, 0, true
FROM tax_rates t
WHERE t.is_system
  AND NOT EXISTS (SELECT 1 FROM tax_rates own WHERE own.company_id = t.company_id AND own.rate = 40 AND own.cess_rate = 0)
ON CONFLICT (company_id, lower(name)) DO NOTHING;
--> statement-breakpoint
SELECT set_config('app.scope_type', '', true);
