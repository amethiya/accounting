-- 0053_approval_rules (M20): approval levels on the review engine.
--
--   * approval_rules: per company; which documents (type and amount band, minimum inclusive, maximum exclusive)
--     need which chain. `route` says whose people check it: the company's own or the managing accounting firm's.
--   * approval_rule_steps: the ordered roles, level 1 first.
--   * review_items gains the chain CAPTURED at submit (a later rule change never moves a document that is
--     already waiting), how many levels are done and who gave them.
--   * review_event_kind gains 'level_approved' (an approval that is not the last one; nothing is posted).
--
-- Reversible: see 0053_approval_rules.down.sql.

ALTER TYPE review_event_kind ADD VALUE IF NOT EXISTS 'level_approved';
--> statement-breakpoint

CREATE TABLE approval_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  route review_route NOT NULL,
  document_type text CHECK (document_type ~ '^[a-z][a-z_]{1,40}$'),
  min_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (min_amount >= 0),
  max_amount numeric(18,2),
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (max_amount IS NULL OR max_amount > min_amount)
);
--> statement-breakpoint
CREATE INDEX approval_rules_match_idx ON approval_rules (company_id, route) WHERE is_active;
--> statement-breakpoint

CREATE TABLE approval_rule_steps (
  company_id uuid NOT NULL,
  rule_id uuid NOT NULL,
  level smallint NOT NULL CHECK (level BETWEEN 1 AND 5),
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  PRIMARY KEY (rule_id, level),
  FOREIGN KEY (company_id, rule_id) REFERENCES approval_rules (company_id, id) ON DELETE CASCADE
);
--> statement-breakpoint

ALTER TABLE review_items
  ADD COLUMN approval_rule_name text,
  ADD COLUMN approval_chain jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(approval_chain) = 'array'),
  ADD COLUMN approvals_done smallint NOT NULL DEFAULT 0,
  ADD COLUMN approval_user_ids uuid[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT review_items_approvals_done_check CHECK (approvals_done BETWEEN 0 AND jsonb_array_length(approval_chain));
--> statement-breakpoint

ALTER TABLE approval_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE approval_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY approval_rules_all ON approval_rules
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE approval_rule_steps ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE approval_rule_steps FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY approval_rule_steps_all ON approval_rule_steps
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
