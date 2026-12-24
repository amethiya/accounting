-- 0031_payment_tracking (T-1712): payment reminders and follow-ups (M49, build step 17).
--
-- The ticket expected 0029, but 0029 (file_retention) and 0030 (reports) were merged first, so this is the
-- next free number.
--
--   * payment_reminders: one row per reminder email (correspondence record: never edited by users, never deleted).
--   * payment_reminder_templates: the company's own default subject and message per language (Q-RPT-02 A); no row means the built-in default text.
--   * payment_follow_ups: in-app follow-ups with an assignee and a due date (versioned, closed not deleted).
--   * Text + CHECK instead of pg enums so a channel or status can be added without an enum migration.
--   * Forced RLS, same company policy as 0026_expenses.sql; composite FK to parties (company_id, id).
--
-- Fully reversible: see 0031_payment_tracking.down.sql.
--> statement-breakpoint

CREATE TABLE payment_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  party_id uuid NOT NULL,
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email')),
  recipients text[] NOT NULL CHECK (cardinality(recipients) BETWEEN 1 AND 5),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 150),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  include_open_items boolean NOT NULL,
  open_items_snapshot jsonb,
  total_due numeric(18,2) NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')),
  failure_code text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id)
);
--> statement-breakpoint

CREATE INDEX payment_reminders_party_idx ON payment_reminders (company_id, party_id, created_at DESC);
--> statement-breakpoint

CREATE TABLE payment_reminder_templates (
  company_id uuid NOT NULL REFERENCES companies(id),
  locale text NOT NULL CHECK (locale IN ('en','hi')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 150),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, locale)
);
--> statement-breakpoint

CREATE TABLE payment_follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  party_id uuid NOT NULL,
  side text NOT NULL CHECK (side IN ('receivable','payable')),
  due_on date NOT NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  assigned_to uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  closed_at timestamptz,
  closed_by uuid REFERENCES users(id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id)
);
--> statement-breakpoint

CREATE INDEX payment_follow_ups_open_idx ON payment_follow_ups (company_id, status, due_on) WHERE status = 'open';
--> statement-breakpoint

CREATE INDEX payment_follow_ups_party_idx ON payment_follow_ups (company_id, party_id);
--> statement-breakpoint

ALTER TABLE payment_reminders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE payment_reminders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY payment_reminders_tenant_isolation ON payment_reminders
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE payment_follow_ups ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE payment_follow_ups FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY payment_follow_ups_tenant_isolation ON payment_follow_ups
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE payment_reminder_templates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE payment_reminder_templates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY payment_reminder_templates_tenant_isolation ON payment_reminder_templates
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
