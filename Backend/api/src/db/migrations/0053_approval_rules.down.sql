-- Down for 0053_approval_rules. The enum value 'level_approved' stays: Postgres cannot drop one, and
-- append-only review_events rows may use it. Unused, it is harmless.
ALTER TABLE review_items
  DROP CONSTRAINT IF EXISTS review_items_approvals_done_check,
  DROP COLUMN IF EXISTS approval_user_ids,
  DROP COLUMN IF EXISTS approvals_done,
  DROP COLUMN IF EXISTS approval_chain,
  DROP COLUMN IF EXISTS approval_rule_name;
DROP TABLE IF EXISTS approval_rule_steps;
DROP TABLE IF EXISTS approval_rules;
