-- 0151_entry_rules: the rules a company sets for each kind of entry (T-6502). An empty object means the defaults.
--
-- Reversible: see 0151_entry_rules.down.sql.
ALTER TABLE company_settings ADD COLUMN entry_rules jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE company_settings ADD CONSTRAINT company_settings_entry_rules_object CHECK (jsonb_typeof(entry_rules) = 'object');
