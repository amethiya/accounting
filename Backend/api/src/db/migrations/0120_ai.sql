-- Help from an outside AI (M57).
--
--   * ai_settings: one row for the whole platform: which AI company, its models and prices, the spending limits, and the key
--     (encrypted; never sent to a browser). Platform only.
--   * ai_agreements: a customer's yes to sending their papers and figures to that AI company. No row = no.
--   * ai_runs: every question asked and what came back. It is the record of what AI suggested, whether a person took it, and
--     what it cost. A run belongs to one company, or to one accounting firm, or (neither) to the platform.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE ai_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_on boolean NOT NULL DEFAULT false,
  provider text NOT NULL DEFAULT 'claude' CHECK (provider IN ('claude', 'bedrock_in', 'openai', 'gemini', 'other')),
  base_url text,
  small_model text NOT NULL,
  small_price_in numeric(10,4) NOT NULL CHECK (small_price_in >= 0),
  small_price_out numeric(10,4) NOT NULL CHECK (small_price_out >= 0),
  reading_model text NOT NULL,
  reading_price_in numeric(10,4) NOT NULL CHECK (reading_price_in >= 0),
  reading_price_out numeric(10,4) NOT NULL CHECK (reading_price_out >= 0),
  rupees_per_dollar numeric(8,2) NOT NULL CHECK (rupees_per_dollar > 0),
  monthly_limit numeric(12,2) NOT NULL CHECK (monthly_limit >= 0),
  company_limit numeric(12,2) NOT NULL CHECK (company_limit >= 0),
  key_encrypted text,
  key_ending text,
  tested_at timestamptz,
  test_ok boolean,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_on OR key_encrypted IS NOT NULL),
  CHECK ((provider = 'other') = (base_url IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO ai_settings (small_model, small_price_in, small_price_out, reading_model, reading_price_in, reading_price_out, rupees_per_dollar, monthly_limit, company_limit)
VALUES ('claude-haiku-5-5', 0.10, 0.50, 'claude-sonnet-5-6', 2, 10, 92, 2000, 100);
--> statement-breakpoint
ALTER TABLE ai_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ai_settings_platform ON ai_settings USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
GRANT SELECT, UPDATE ON ai_settings TO books_app;
--> statement-breakpoint
REVOKE INSERT, DELETE, TRUNCATE ON ai_settings FROM books_app;
--> statement-breakpoint
CREATE TABLE ai_agreements (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  agreed boolean NOT NULL,
  -- owner: someone of the business said yes. firm: the accountant says they hold the customer's written permission.
  agreed_by_side text NOT NULL CHECK (agreed_by_side IN ('owner', 'firm')),
  changed_by uuid NOT NULL REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE ai_agreements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_agreements FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ai_agreements_tenant ON ai_agreements USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON ai_agreements TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON ai_agreements FROM books_app;
--> statement-breakpoint
CREATE TABLE ai_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id) ON DELETE RESTRICT,
  ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE RESTRICT,
  feature text NOT NULL CHECK (feature IN ('bill_read', 'statement_read', 'bank_lines', 'books_check', 'client_question', 'reminder_text', 'photo_check', 'business_note', 'sale_words', 'improve_note')),
  input jsonb NOT NULL,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'done', 'failed')),
  problem text,
  result jsonb,
  provider text,
  model text,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  -- In rupees, at the prices in force when it ran.
  cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  decided text CHECK (decided IN ('accepted', 'dismissed')),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CHECK (company_id IS NULL OR ca_firm_id IS NULL),
  CHECK ((state = 'failed') = (problem IS NOT NULL)),
  CHECK (state <> 'done' OR finished_at IS NOT NULL),
  CHECK ((decided IS NULL) = (decided_by IS NULL) AND (decided IS NULL) = (decided_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX ai_runs_month_idx ON ai_runs (created_at);
--> statement-breakpoint
CREATE INDEX ai_runs_company_idx ON ai_runs (company_id, created_at DESC) WHERE company_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX ai_runs_latest_idx ON ai_runs (created_by, feature, created_at DESC);
--> statement-breakpoint
CREATE INDEX ai_runs_waiting_idx ON ai_runs (created_at) WHERE state = 'waiting';
--> statement-breakpoint
ALTER TABLE ai_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_runs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ai_runs_scope ON ai_runs
  USING (app_is_platform_scope() OR company_id = app_current_company() OR (company_id IS NULL AND ca_firm_id = app_current_ca_firm()))
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company() OR (company_id IS NULL AND ca_firm_id = app_current_ca_firm()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON ai_runs TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON ai_runs FROM books_app;
