-- Sales leads: stages, leads with the items they want, follow-ups and the history of stage moves.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE lead_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  kind text NOT NULL CHECK (kind IN ('open', 'won', 'lost')),
  position integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE lead_stages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE lead_stages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lead_stages_tenant ON lead_stages USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON lead_stages TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON lead_stages FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX lead_stages_name_uq ON lead_stages (company_id, lower(name));
--> statement-breakpoint
CREATE UNIQUE INDEX lead_stages_end_uq ON lead_stages (company_id, kind) WHERE kind <> 'open';
--> statement-breakpoint
CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  contact_name text,
  phone text,
  email text,
  city text,
  source text NOT NULL CHECK (source IN ('referral', 'website', 'walk_in', 'phone', 'advert', 'social', 'event', 'other')),
  stage_id uuid NOT NULL,
  owner_id uuid REFERENCES users(id),
  expected_value numeric(18,2) NOT NULL DEFAULT 0 CHECK (expected_value >= 0),
  expected_on date,
  notes text,
  lost_reason text,
  customer_id uuid,
  quotation_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  FOREIGN KEY (company_id, stage_id) REFERENCES lead_stages (company_id, id),
  FOREIGN KEY (company_id, customer_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, quotation_id) REFERENCES sales_documents (company_id, id) ON DELETE SET NULL (quotation_id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY leads_tenant ON leads USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON leads TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON leads FROM books_app;
--> statement-breakpoint
CREATE INDEX leads_stage_idx ON leads (company_id, stage_id);
--> statement-breakpoint
CREATE INDEX leads_owner_idx ON leads (company_id, owner_id);
--> statement-breakpoint
CREATE TABLE lead_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  rate numeric(18,4) NOT NULL CHECK (rate >= 0),
  UNIQUE (company_id, lead_id, line_no),
  FOREIGN KEY (company_id, lead_id) REFERENCES leads (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE lead_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE lead_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lead_items_tenant ON lead_items USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON lead_items TO books_app;
--> statement-breakpoint
GRANT DELETE ON lead_items TO books_app;
--> statement-breakpoint
CREATE TABLE lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('note', 'call', 'meeting', 'message', 'follow_up')),
  note text NOT NULL,
  due_on date,
  done_at timestamptz,
  done_by uuid REFERENCES users(id),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind = 'follow_up') = (due_on IS NOT NULL)),
  FOREIGN KEY (company_id, lead_id) REFERENCES leads (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE lead_activities ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE lead_activities FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lead_activities_tenant ON lead_activities USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON lead_activities TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON lead_activities FROM books_app;
--> statement-breakpoint
CREATE INDEX lead_activities_lead_idx ON lead_activities (company_id, lead_id);
--> statement-breakpoint
CREATE INDEX lead_activities_due_idx ON lead_activities (company_id, due_on) WHERE done_at IS NULL AND due_on IS NOT NULL;
--> statement-breakpoint
CREATE TABLE lead_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL,
  from_stage_id uuid,
  to_stage_id uuid NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (company_id, lead_id) REFERENCES leads (company_id, id),
  FOREIGN KEY (company_id, from_stage_id) REFERENCES lead_stages (company_id, id),
  FOREIGN KEY (company_id, to_stage_id) REFERENCES lead_stages (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE lead_stage_history ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE lead_stage_history FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lead_stage_history_tenant ON lead_stage_history USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON lead_stage_history TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON lead_stage_history FROM books_app;
--> statement-breakpoint
CREATE INDEX lead_stage_history_idx ON lead_stage_history (company_id, lead_id);
