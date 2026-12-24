-- T-5501: bank rules. "A line that says UPI RAMESH is rent." A rule only fills in who a line belongs to; posting to the
-- books still needs a person. A removed rule stays, because lines it filled still point at it.

CREATE TABLE statement_bank_rules (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES companies(id),
  match_text         text NOT NULL,
  match_key          text NOT NULL CHECK (match_key <> ''),
  direction          text NOT NULL DEFAULT 'any' CHECK (direction IN ('any', 'debit', 'credit')),
  bank_account_id    uuid,
  amount_min         numeric(18,2) CHECK (amount_min >= 0),
  amount_max         numeric(18,2) CHECK (amount_max >= 0),
  statement_party_id uuid NOT NULL REFERENCES statement_parties(id),
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'removed')),
  created_by         uuid NOT NULL REFERENCES users(id),
  updated_by         uuid NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, bank_account_id) REFERENCES bank_accounts (company_id, id),
  CHECK (amount_min IS NULL OR amount_max IS NULL OR amount_min <= amount_max)
);
--> statement-breakpoint
-- One rule for the same words and conditions.
CREATE UNIQUE INDEX statement_bank_rules_once ON statement_bank_rules
  (company_id, match_key, direction, COALESCE(bank_account_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(amount_min, -1), COALESCE(amount_max, -1))
  WHERE status <> 'removed';
--> statement-breakpoint
CREATE INDEX statement_bank_rules_party_idx ON statement_bank_rules (company_id, statement_party_id);
--> statement-breakpoint

-- Set while the rule's choice stands; cleared when a person takes the line back.
ALTER TABLE statement_txns
  ADD COLUMN assigned_rule_id uuid,
  ADD CONSTRAINT statement_txns_rule_fk FOREIGN KEY (company_id, assigned_rule_id) REFERENCES statement_bank_rules (company_id, id),
  ADD CONSTRAINT statement_txns_rule_chk CHECK (assigned_rule_id IS NULL OR assigned_party_id IS NOT NULL);
--> statement-breakpoint
CREATE INDEX statement_txns_rule_idx ON statement_txns (company_id, assigned_rule_id) WHERE assigned_rule_id IS NOT NULL;
--> statement-breakpoint

REVOKE DELETE ON statement_bank_rules FROM books_app;
--> statement-breakpoint
ALTER TABLE statement_bank_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE statement_bank_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY statement_bank_rules_tenant_isolation ON statement_bank_rules
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
