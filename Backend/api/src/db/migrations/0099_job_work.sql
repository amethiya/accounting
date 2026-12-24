-- Job work: our material sent to a job worker, or a customer's material worked on by us.
-- Never edit this file once it has been applied anywhere.

-- Our material keeps its value while a job worker has it: it moves to this one store, which no screen offers to choose.
ALTER TABLE godowns ADD COLUMN job_work boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE UNIQUE INDEX godowns_job_work_key ON godowns (company_id) WHERE job_work;
--> statement-breakpoint
CREATE TABLE job_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  -- 'sent': our material, their work. 'received': the customer's material, our work.
  side text NOT NULL CHECK (side IN ('sent', 'received')),
  party_id uuid NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  rate numeric(18,2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  due_on date,
  from_godown_id uuid,
  to_godown_id uuid,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'done', 'cancelled')),
  notes text,
  cancel_reason text,
  UNIQUE (company_id, code),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, from_godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, to_godown_id) REFERENCES godowns (company_id, id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE job_orders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE job_orders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY job_orders_tenant ON job_orders USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON job_orders TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON job_orders FROM books_app;
--> statement-breakpoint
CREATE INDEX job_orders_status_idx ON job_orders (company_id, status, due_on);
--> statement-breakpoint
CREATE TABLE job_order_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  job_order_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  UNIQUE (job_order_id, item_id),
  FOREIGN KEY (company_id, job_order_id) REFERENCES job_orders (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE job_order_materials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE job_order_materials FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY job_order_materials_tenant ON job_order_materials USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON job_order_materials TO books_app;
--> statement-breakpoint
CREATE TABLE job_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  job_order_id uuid NOT NULL,
  step_no integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('material', 'finish', 'return', 'deliver')),
  moved_on date NOT NULL,
  -- Our delivery challan, when goods left our premises.
  challan_number text,
  -- The other side's challan number.
  reference text,
  charge numeric(18,2) NOT NULL DEFAULT 0 CHECK (charge >= 0),
  note text,
  void_reason text,
  voided_at timestamptz,
  UNIQUE (job_order_id, step_no),
  UNIQUE (company_id, challan_number),
  FOREIGN KEY (company_id, job_order_id) REFERENCES job_orders (company_id, id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE job_moves ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE job_moves FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY job_moves_tenant ON job_moves USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON job_moves TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON job_moves FROM books_app;
--> statement-breakpoint
CREATE INDEX job_moves_date_idx ON job_moves (company_id, moved_on);
--> statement-breakpoint
CREATE TABLE job_move_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  move_id uuid NOT NULL,
  line_no integer NOT NULL,
  -- 'own': our own material used on a customer's job.
  role text NOT NULL CHECK (role IN ('material', 'product', 'own')),
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity >= 0),
  lost numeric(18,4) NOT NULL DEFAULT 0 CHECK (lost >= 0),
  -- Zero for a customer's material: it is not ours to value.
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  lots jsonb NOT NULL DEFAULT '[]'::jsonb,
  CHECK (quantity + lost > 0),
  FOREIGN KEY (company_id, move_id) REFERENCES job_moves (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE job_move_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE job_move_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY job_move_lines_tenant ON job_move_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON job_move_lines TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON job_move_lines FROM books_app;
--> statement-breakpoint
CREATE INDEX job_move_lines_move_idx ON job_move_lines (company_id, move_id);
