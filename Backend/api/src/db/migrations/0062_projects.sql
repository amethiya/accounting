-- Job costing: projects, the people who work on them, their time, and which entries in the books belong to a project.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  customer_id uuid,
  billing text NOT NULL CHECK (billing IN ('time', 'fixed')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_hold', 'done')),
  start_on date,
  end_on date CHECK (end_on >= start_on),
  contract_value numeric(18,2) CHECK (contract_value >= 0),
  budget_cost numeric(18,2) CHECK (budget_cost >= 0),
  budget_hours numeric(18,4) CHECK (budget_hours >= 0),
  notes text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  FOREIGN KEY (company_id, customer_id) REFERENCES parties (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY projects_tenant ON projects USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON projects TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON projects FROM books_app;
--> statement-breakpoint
CREATE TABLE project_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  bill_rate numeric(18,4) NOT NULL DEFAULT 0 CHECK (bill_rate >= 0),
  cost_rate numeric(18,4) NOT NULL DEFAULT 0 CHECK (cost_rate >= 0),
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE project_people ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project_people FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY project_people_tenant ON project_people USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON project_people TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON project_people FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX project_people_name_uq ON project_people (company_id, lower(name));
--> statement-breakpoint
CREATE TABLE project_time (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  project_id uuid NOT NULL,
  person_id uuid NOT NULL,
  worked_on date NOT NULL,
  hours numeric(6,2) NOT NULL CHECK (hours > 0 AND hours <= 24),
  note text,
  billable boolean NOT NULL DEFAULT true,
  bill_rate numeric(18,4) NOT NULL CHECK (bill_rate >= 0),
  cost_rate numeric(18,4) NOT NULL CHECK (cost_rate >= 0),
  invoice_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, project_id) REFERENCES projects (company_id, id),
  FOREIGN KEY (company_id, person_id) REFERENCES project_people (company_id, id),
  FOREIGN KEY (company_id, invoice_id) REFERENCES sales_documents (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE project_time ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project_time FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY project_time_tenant ON project_time USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON project_time TO books_app;
--> statement-breakpoint
GRANT DELETE ON project_time TO books_app;
--> statement-breakpoint
CREATE INDEX project_time_project_idx ON project_time (company_id, project_id, worked_on);
--> statement-breakpoint
CREATE INDEX project_time_person_idx ON project_time (company_id, person_id, worked_on);
--> statement-breakpoint
CREATE TABLE project_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  project_id uuid NOT NULL,
  -- An entry made from a document keeps its tag when the document is reissued, so the document is remembered, not only the entry.
  voucher_id uuid,
  source_type text,
  source_id uuid,
  share numeric(5,2) NOT NULL DEFAULT 100 CHECK (share > 0 AND share <= 100),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((source_type IS NULL) = (source_id IS NULL)),
  CHECK (voucher_id IS NOT NULL OR source_id IS NOT NULL),
  FOREIGN KEY (company_id, project_id) REFERENCES projects (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE project_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY project_entries_tenant ON project_entries USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON project_entries TO books_app;
--> statement-breakpoint
GRANT DELETE ON project_entries TO books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX project_entries_source_uq ON project_entries (company_id, project_id, source_type, source_id) WHERE source_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX project_entries_voucher_uq ON project_entries (company_id, project_id, voucher_id) WHERE voucher_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX project_entries_source_idx ON project_entries (company_id, source_type, source_id);
--> statement-breakpoint
CREATE INDEX project_entries_voucher_idx ON project_entries (company_id, voucher_id);
--> statement-breakpoint
CREATE INDEX voucher_lines_project_idx ON voucher_lines (company_id, project_id) WHERE project_id IS NOT NULL;
