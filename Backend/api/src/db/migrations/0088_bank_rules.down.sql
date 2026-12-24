-- Reverse of 0088_bank_rules.sql (tooling only, never run in production). Lines keep the party a rule gave them.
ALTER TABLE statement_txns DROP COLUMN IF EXISTS assigned_rule_id;
DROP TABLE IF EXISTS statement_bank_rules;
