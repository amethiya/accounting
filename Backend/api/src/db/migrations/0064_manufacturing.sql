-- Manufacturing: recipes, work orders, and the materials and finished goods that move on them.
-- Never edit this file once it has been applied anywhere.

-- PG16: ADD VALUE is allowed inside the migration transaction as long as the new values are not used in it.
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'production_out';
--> statement-breakpoint
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'production_in';
--> statement-breakpoint
CREATE TABLE recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL,
  makes numeric(18,4) NOT NULL CHECK (makes > 0),
  extra_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (extra_cost >= 0),
  active boolean NOT NULL DEFAULT true,
  notes text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE recipes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE recipes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipes_tenant ON recipes USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON recipes TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON recipes FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX recipes_item_uq ON recipes (company_id, item_id) WHERE active;
--> statement-breakpoint
CREATE TABLE recipe_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  recipe_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  waste_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (waste_percent BETWEEN 0 AND 100),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipe_id, line_no),
  UNIQUE (recipe_id, item_id),
  FOREIGN KEY (company_id, recipe_id) REFERENCES recipes (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE recipe_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE recipe_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipe_lines_tenant ON recipe_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON recipe_lines TO books_app;
--> statement-breakpoint
GRANT DELETE ON recipe_lines TO books_app;
--> statement-breakpoint
CREATE INDEX recipe_lines_item_idx ON recipe_lines (company_id, item_id);
--> statement-breakpoint
CREATE TABLE work_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  recipe_id uuid NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  -- The recipe's extra cost for this quantity as it was when the order was made.
  extra_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (extra_cost >= 0),
  due_on date,
  from_godown_id uuid,
  to_godown_id uuid,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'done', 'cancelled')),
  notes text,
  cancel_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  FOREIGN KEY (company_id, recipe_id) REFERENCES recipes (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, from_godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, to_godown_id) REFERENCES godowns (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE work_orders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY work_orders_tenant ON work_orders USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON work_orders TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON work_orders FROM books_app;
--> statement-breakpoint
CREATE INDEX work_orders_status_idx ON work_orders (company_id, status, due_on);
--> statement-breakpoint
CREATE TABLE work_order_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  work_order_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (work_order_id, item_id),
  FOREIGN KEY (company_id, work_order_id) REFERENCES work_orders (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE work_order_materials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE work_order_materials FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY work_order_materials_tenant ON work_order_materials USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON work_order_materials TO books_app;
--> statement-breakpoint
GRANT DELETE ON work_order_materials TO books_app;
--> statement-breakpoint
CREATE TABLE production_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  work_order_id uuid NOT NULL,
  step_no integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('issue', 'return', 'finish')),
  moved_on date NOT NULL,
  scrapped numeric(18,4) NOT NULL DEFAULT 0 CHECK (scrapped >= 0),
  extra_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (extra_cost >= 0),
  -- Material cost taken into the finished goods of this step.
  absorbed numeric(18,2) NOT NULL DEFAULT 0,
  note text,
  void_reason text,
  voided_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (work_order_id, step_no),
  FOREIGN KEY (company_id, work_order_id) REFERENCES work_orders (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE production_moves ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE production_moves FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY production_moves_tenant ON production_moves USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON production_moves TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON production_moves FROM books_app;
--> statement-breakpoint
CREATE INDEX production_moves_date_idx ON production_moves (company_id, moved_on);
--> statement-breakpoint
CREATE TABLE production_move_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  move_id uuid NOT NULL,
  item_id uuid NOT NULL,
  godown_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  -- A finish step's scrap worth keeping, apart from the item the order makes.
  byproduct boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, move_id) REFERENCES production_moves (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE production_move_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE production_move_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY production_move_lines_tenant ON production_move_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON production_move_lines TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON production_move_lines FROM books_app;
--> statement-breakpoint
CREATE INDEX production_move_lines_move_idx ON production_move_lines (company_id, move_id);
