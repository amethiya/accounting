-- 0108_sign_offs: a customer reads the final figures and approves them before the accountant files.
--
--   Each request keeps its own copy of the figures (never changed afterwards) and a hash of what they were made from. When
--   the books no longer give that hash, the request becomes 'outdated' and the approval no longer counts. Who approved,
--   under which name and when is written once; a trigger refuses to change it.
--> statement-breakpoint
CREATE TABLE sign_offs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('year_accounts', 'gstr1', 'gstr3b')),
  -- A GST return period (YYYY-MM or YYYY-Qn), or the first day of the financial year.
  period text NOT NULL,
  date_from date NOT NULL,
  date_to date NOT NULL CHECK (date_to >= date_from),
  figures jsonb NOT NULL,
  figures_hash char(64) NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'changes_asked', 'cancelled', 'outdated')),
  message text CHECK (message IS NULL OR char_length(message) BETWEEN 1 AND 1000),
  due_on date,
  requested_by uuid NOT NULL REFERENCES users(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES users(id),
  decided_name text,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) BETWEEN 1 AND 1000),
  -- True when an approval stood and the figures changed after it.
  approval_void boolean NOT NULL DEFAULT false,
  ended_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((decided_by IS NULL) = (decided_at IS NULL) AND (decided_by IS NULL) = (decided_name IS NULL)),
  CHECK (status NOT IN ('approved', 'changes_asked') OR decided_by IS NOT NULL),
  CHECK (NOT approval_void OR (status = 'outdated' AND decided_by IS NOT NULL)),
  CHECK (status <> 'changes_asked' OR decision_note IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX sign_offs_one_live_idx ON sign_offs (company_id, kind, period) WHERE status IN ('waiting', 'approved');
--> statement-breakpoint
CREATE INDEX sign_offs_list_idx ON sign_offs (company_id, requested_at DESC);
--> statement-breakpoint
CREATE FUNCTION sign_offs_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.company_id, NEW.ca_firm_id, NEW.kind, NEW.period, NEW.date_from, NEW.date_to, NEW.figures, NEW.figures_hash, NEW.message, NEW.due_on, NEW.requested_by, NEW.requested_at)
     IS DISTINCT FROM
     (OLD.company_id, OLD.ca_firm_id, OLD.kind, OLD.period, OLD.date_from, OLD.date_to, OLD.figures, OLD.figures_hash, OLD.message, OLD.due_on, OLD.requested_by, OLD.requested_at) THEN
    RAISE EXCEPTION 'sign_offs: the figures and the request cannot be changed';
  END IF;
  IF OLD.decided_by IS NOT NULL AND (NEW.decided_by, NEW.decided_name, NEW.decided_at, NEW.decision_note) IS DISTINCT FROM (OLD.decided_by, OLD.decided_name, OLD.decided_at, OLD.decision_note) THEN
    RAISE EXCEPTION 'sign_offs: a decision cannot be changed';
  END IF;
  IF NEW.status <> OLD.status AND NOT (OLD.status = 'waiting' OR (OLD.status = 'approved' AND NEW.status = 'outdated')) THEN
    RAISE EXCEPTION 'sign_offs: % cannot become %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER sign_offs_guard BEFORE UPDATE ON sign_offs FOR EACH ROW EXECUTE FUNCTION sign_offs_guard();
--> statement-breakpoint
REVOKE DELETE ON sign_offs FROM books_app;
--> statement-breakpoint
ALTER TABLE sign_offs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sign_offs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sign_offs_select ON sign_offs FOR SELECT USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY sign_offs_firm_select ON sign_offs FOR SELECT
  USING (app_current_ca_firm() IS NOT NULL AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = app_current_ca_firm() AND e.company_id = sign_offs.company_id AND e.status = 'active'));
--> statement-breakpoint
CREATE POLICY sign_offs_insert ON sign_offs FOR INSERT WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY sign_offs_update ON sign_offs FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
