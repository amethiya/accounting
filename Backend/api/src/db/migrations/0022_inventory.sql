-- 0022_inventory (T-1201): inventory foundation (M14, build step 12).
--
--   * enums stock_movement_kind / stock_direction / inventory_doc_status / stock_adjustment_reason / valuation_method
--   * godowns (one default per company, backfilled), stock_transfers(+lines), stock_adjustments(+lines),
--     stock_movements (the append-only stock ledger), inventory_valuation_methods
--   * guards (SQLSTATE BKI01): movements are append-only except a one-time void stamp; posted documents
--     only become voided; discarded/voided documents are immutable; lines of a non-draft header are frozen
--   * REVOKE DELETE on the ledger and the document headers; forced RLS on all seven tables
--
-- Quantities and unit costs are NUMERIC(18,4); nothing here is float (HANDOFF §9.7).
-- Deviation from the ticket DDL: godowns.created_by is nullable, because the ticket's backfill assumed a
-- companies.created_by column that does not exist, and system provisioning (demo seed) has no acting user.
-- Reversible: see 0022_inventory.down.sql.

SELECT set_config('app.scope_type', 'platform', true);
--> statement-breakpoint

CREATE TYPE stock_movement_kind AS ENUM ('transfer_out','transfer_in','adjustment_in','adjustment_out');
--> statement-breakpoint
CREATE TYPE stock_direction AS ENUM ('in','out');
--> statement-breakpoint
CREATE TYPE inventory_doc_status AS ENUM ('draft','posted','discarded','voided');
--> statement-breakpoint
CREATE TYPE stock_adjustment_reason AS ENUM ('shortage','damage','expiry','excess','physical_count','other');
--> statement-breakpoint
CREATE TYPE valuation_method AS ENUM ('weighted_average','fifo');
--> statement-breakpoint

-- items has no (company_id, id) key yet; the composite FKs below need one (same pattern as review_items).
ALTER TABLE items ADD CONSTRAINT items_company_id_id_key UNIQUE (company_id, id);
--> statement-breakpoint

CREATE TABLE godowns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 20),
  address text CHECK (address IS NULL OR length(address) <= 500),
  is_default boolean NOT NULL DEFAULT false,
  status master_status NOT NULL DEFAULT 'active',
  created_by uuid REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (NOT is_default OR status = 'active')
);
--> statement-breakpoint
CREATE UNIQUE INDEX godowns_company_name_key ON godowns (company_id, lower(name));
--> statement-breakpoint
CREATE UNIQUE INDEX godowns_company_code_key ON godowns (company_id, lower(code)) WHERE code IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX godowns_one_default ON godowns (company_id) WHERE is_default;
--> statement-breakpoint

CREATE TABLE stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  status inventory_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text, series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  from_godown_id uuid NOT NULL, to_godown_id uuid NOT NULL,
  narration text CHECK (narration IS NULL OR length(narration) <= 500),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  posted_by uuid REFERENCES users(id), approved_by uuid REFERENCES users(id), posted_at timestamptz,
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, from_godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, to_godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  CHECK (from_godown_id <> to_godown_id),
  CHECK ((number IS NOT NULL) = (status IN ('posted','voided'))),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX stock_transfers_number_key ON stock_transfers (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
--> statement-breakpoint
CREATE INDEX stock_transfers_company_date_idx ON stock_transfers (company_id, date DESC, id);
--> statement-breakpoint

CREATE TABLE stock_transfer_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, transfer_id uuid NOT NULL, line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  item_id uuid NOT NULL, quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  narration text CHECK (narration IS NULL OR length(narration) <= 200),
  UNIQUE (transfer_id, line_no), UNIQUE (transfer_id, item_id),
  FOREIGN KEY (company_id, transfer_id) REFERENCES stock_transfers (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id)
);
--> statement-breakpoint

CREATE TABLE stock_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  status inventory_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text, series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  narration text CHECK (narration IS NULL OR length(narration) <= 500),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  posted_by uuid REFERENCES users(id), approved_by uuid REFERENCES users(id), posted_at timestamptz,
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  CHECK ((number IS NOT NULL) = (status IN ('posted','voided'))),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX stock_adjustments_number_key ON stock_adjustments (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
--> statement-breakpoint
CREATE INDEX stock_adjustments_company_date_idx ON stock_adjustments (company_id, date DESC, id);
--> statement-breakpoint

CREATE TABLE stock_adjustment_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, adjustment_id uuid NOT NULL, line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  item_id uuid NOT NULL, godown_id uuid NOT NULL,
  direction stock_direction NOT NULL, quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(18,4) CHECK (unit_cost IS NULL OR (unit_cost >= 0 AND direction = 'in')),
  reason stock_adjustment_reason NOT NULL,
  narration text CHECK (narration IS NULL OR length(narration) <= 200),
  UNIQUE (adjustment_id, line_no), UNIQUE (adjustment_id, item_id, godown_id, direction),
  FOREIGN KEY (company_id, adjustment_id) REFERENCES stock_adjustments (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id)
);
--> statement-breakpoint

CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  company_id uuid NOT NULL, item_id uuid NOT NULL, godown_id uuid NOT NULL,
  movement_date date NOT NULL, kind stock_movement_kind NOT NULL, direction stock_direction NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(18,4) CHECK (unit_cost IS NULL OR (unit_cost >= 0 AND direction = 'in')),
  source_module text NOT NULL, source_type text NOT NULL, source_id uuid NOT NULL, source_line_id uuid,
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz, voided_by uuid REFERENCES users(id), void_reason text,
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  CHECK ((voided_at IS NULL) = (voided_by IS NULL)),
  CHECK (kind NOT IN ('transfer_out','transfer_in') OR unit_cost IS NULL)
);
--> statement-breakpoint
CREATE INDEX stock_movements_item_date_idx ON stock_movements (company_id, item_id, movement_date, seq) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX stock_movements_godown_idx ON stock_movements (company_id, godown_id, item_id) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX stock_movements_source_idx ON stock_movements (company_id, source_type, source_id);
--> statement-breakpoint

CREATE TABLE inventory_valuation_methods (
  company_id uuid NOT NULL, financial_year_id uuid NOT NULL,
  method valuation_method NOT NULL,
  set_by uuid NOT NULL REFERENCES users(id), set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, financial_year_id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id)
);
--> statement-breakpoint

-- ------------------------------------------------------------------ guards (BKI01)

CREATE FUNCTION inventory_movements_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'a voided stock movement is final' USING ERRCODE = 'BKI01';
  END IF;
  IF (to_jsonb(NEW) - 'voided_at' - 'voided_by' - 'void_reason') IS DISTINCT FROM (to_jsonb(OLD) - 'voided_at' - 'voided_by' - 'void_reason') THEN
    RAISE EXCEPTION 'stock_movements is append-only: only the one-time void stamp may change' USING ERRCODE = 'BKI01';
  END IF;
  IF NEW.voided_at IS NULL OR NEW.voided_by IS NULL THEN
    RAISE EXCEPTION 'stock_movements may only be updated to stamp a void' USING ERRCODE = 'BKI01';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_movements_guard BEFORE UPDATE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION inventory_movements_guard();
--> statement-breakpoint

-- Documents: draft -> posted | discarded; posted -> voided only; discarded / voided are final.
CREATE FUNCTION inventory_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION '% can only be inserted as a draft', TG_TABLE_NAME USING ERRCODE = 'BKI01';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION '% version cannot decrease', TG_TABLE_NAME USING ERRCODE = 'BKI01';
  END IF;
  IF OLD.status IN ('voided', 'discarded') THEN
    RAISE EXCEPTION 'a % document is final', OLD.status USING ERRCODE = 'BKI01';
  END IF;
  IF OLD.status = 'posted' THEN
    IF NEW.status <> 'voided' THEN
      RAISE EXCEPTION 'a posted document can only be voided' USING ERRCODE = 'BKI01';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'version' - 'updated_by' - 'updated_at' - 'voided_by' - 'voided_at' - 'void_reason')
       IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'version' - 'updated_by' - 'updated_at' - 'voided_by' - 'voided_at' - 'void_reason') THEN
      RAISE EXCEPTION 'a posted document cannot be edited, only voided' USING ERRCODE = 'BKI01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_transfers_guard BEFORE INSERT OR UPDATE ON stock_transfers
  FOR EACH ROW EXECUTE FUNCTION inventory_documents_guard();
--> statement-breakpoint
CREATE TRIGGER stock_adjustments_guard BEFORE INSERT OR UPDATE ON stock_adjustments
  FOR EACH ROW EXECUTE FUNCTION inventory_documents_guard();
--> statement-breakpoint

-- Lines are writable only while their header is a draft. TG_ARGV[0] = header table, TG_ARGV[1] = header FK column.
CREATE FUNCTION inventory_lines_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_company uuid;
  v_header uuid;
  v_status inventory_doc_status;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_company := to_jsonb(OLD) ->> 'company_id'; v_header := to_jsonb(OLD) ->> TG_ARGV[1];
  ELSE
    v_company := to_jsonb(NEW) ->> 'company_id'; v_header := to_jsonb(NEW) ->> TG_ARGV[1];
  END IF;
  EXECUTE format('SELECT status FROM %I WHERE company_id = $1 AND id = $2', TG_ARGV[0])
    INTO v_status USING v_company, v_header;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'lines of a non-draft document are frozen' USING ERRCODE = 'BKI01';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_transfer_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON stock_transfer_lines
  FOR EACH ROW EXECUTE FUNCTION inventory_lines_guard('stock_transfers', 'transfer_id');
--> statement-breakpoint
CREATE TRIGGER stock_adjustment_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON stock_adjustment_lines
  FOR EACH ROW EXECUTE FUNCTION inventory_lines_guard('stock_adjustments', 'adjustment_id');
--> statement-breakpoint

-- --------------------------------------------------------- privileges and RLS
-- 0001's default privileges grant DELETE on every new table: take it back where history must stay.

REVOKE DELETE ON stock_movements, stock_transfers, stock_adjustments, inventory_valuation_methods FROM books_app;
--> statement-breakpoint
ALTER TABLE godowns ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE godowns FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY godowns_tenant_isolation ON godowns
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_transfers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_transfers_tenant_isolation ON stock_transfers
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE stock_transfer_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_transfer_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_transfer_lines_tenant_isolation ON stock_transfer_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE stock_adjustments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_adjustments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_adjustments_tenant_isolation ON stock_adjustments
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE stock_adjustment_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_adjustment_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_adjustment_lines_tenant_isolation ON stock_adjustment_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_movements FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_movements_tenant_isolation ON stock_movements
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE inventory_valuation_methods ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE inventory_valuation_methods FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY inventory_valuation_methods_tenant_isolation ON inventory_valuation_methods
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

-- ------------------------------------------------------------------- backfill
-- One active default godown per existing company. companies has no creator column, so created_by stays NULL
-- (system-provisioned).

INSERT INTO godowns (company_id, name, is_default, status)
SELECT c.id, 'Main Godown', true, 'active'
  FROM companies c
 WHERE NOT EXISTS (SELECT 1 FROM godowns g WHERE g.company_id = c.id AND g.is_default);
--> statement-breakpoint

SELECT set_config('app.scope_type', '', true);
