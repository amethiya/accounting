-- 0017_company_settings (T-0901, M4): one settings record per company, plus review-policy
-- overrides and feature toggles.
--
--   * enums review_policy / print_paper_size
--   * company_settings (document defaults, print settings, default language, review policy,
--     a `version` for optimistic concurrency), company_review_policy_overrides, company_feature_toggles
--   * UNIQUE (company_id, id) on bank_accounts (composite FK target; ledgers already has one, 0011)
--   * forced RLS on all three tables (the 0006 pattern); company_settings is never deleted
--   * backfill: every existing company gets a row, rounding on with its Round Off ledger when present
--
-- NUMBERING: this is 0017; T-0902 owns 0018.
-- Reversible: see 0017_company_settings.down.sql.
-- The backfill widens the session to platform scope for this transaction and resets it at the end.

SELECT set_config('app.scope_type', 'platform', true);
--> statement-breakpoint

CREATE TYPE review_policy AS ENUM ('auto','practice','internal','none');
--> statement-breakpoint
CREATE TYPE print_paper_size AS ENUM ('a4','a5');
--> statement-breakpoint

CREATE UNIQUE INDEX bank_accounts_company_id_key ON bank_accounts (company_id, id);
--> statement-breakpoint

CREATE TABLE company_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  default_locale text NOT NULL DEFAULT 'en' CHECK (char_length(default_locale) BETWEEN 2 AND 10),
  tax_inclusive_pricing boolean NOT NULL DEFAULT false,
  round_off_enabled boolean NOT NULL DEFAULT true,
  round_off_ledger_id uuid,
  default_payment_terms_days smallint NOT NULL DEFAULT 0 CHECK (default_payment_terms_days BETWEEN 0 AND 365),
  review_policy review_policy NOT NULL DEFAULT 'auto',
  print_paper_size print_paper_size NOT NULL DEFAULT 'a4',
  print_show_logo boolean NOT NULL DEFAULT true,
  print_show_bank_details boolean NOT NULL DEFAULT true,
  print_bank_account_id uuid,
  print_show_signature boolean NOT NULL DEFAULT true,
  print_signatory_label text CHECK (char_length(print_signatory_label) <= 60),
  print_terms text CHECK (char_length(print_terms) <= 2000),
  print_footer text CHECK (char_length(print_footer) <= 500),
  print_watermark_pending_review boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  FOREIGN KEY (company_id, round_off_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, print_bank_account_id) REFERENCES bank_accounts (company_id, id),
  CHECK (NOT round_off_enabled OR round_off_ledger_id IS NOT NULL)
);
--> statement-breakpoint

CREATE TABLE company_review_policy_overrides (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_type text NOT NULL CHECK (document_type ~ '^[a-z][a-z_]{1,40}$'),
  policy review_policy NOT NULL CHECK (policy <> 'auto'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  PRIMARY KEY (company_id, document_type)
);
--> statement-breakpoint

CREATE TABLE company_feature_toggles (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  feature_key text NOT NULL CHECK (feature_key ~ '^[a-z][a-z_]{1,40}$'),
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  PRIMARY KEY (company_id, feature_key)
);
--> statement-breakpoint

-- ------------------------------------------------------------------ backfill (D13)
-- The Round Off ledger is found by name under the Indirect Expenses system group; if a company
-- has none, rounding is provisioned off with no ledger (never an error).

INSERT INTO company_settings (company_id, round_off_enabled, round_off_ledger_id)
SELECT c.id,
       r.id IS NOT NULL,
       r.id
  FROM companies c
  LEFT JOIN LATERAL (
    SELECT l.id
      FROM ledgers l
      JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
     WHERE l.company_id = c.id AND g.system_key = 'indirect_expenses' AND lower(l.name) = 'round off'
     ORDER BY l.created_at
     LIMIT 1
  ) r ON true
ON CONFLICT (company_id) DO NOTHING;
--> statement-breakpoint

-- ------------------------------------------------------------------------ RLS

ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_settings_tenant_isolation ON company_settings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE company_review_policy_overrides ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_review_policy_overrides FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_review_policy_overrides_tenant_isolation ON company_review_policy_overrides
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE company_feature_toggles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_feature_toggles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_feature_toggles_tenant_isolation ON company_feature_toggles
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

-- --------------------------------------------------------------------- grants
-- The settings row is permanent. Overrides and toggles keep DELETE (removing a row = inherit / default).

REVOKE DELETE ON company_settings FROM books_app;
--> statement-breakpoint

SELECT set_config('app.scope_type', '', true);
