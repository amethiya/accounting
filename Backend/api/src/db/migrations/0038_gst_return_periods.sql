-- 0038_gst_return_periods (T-1908, M12, build step 19): where each company's GSTR-1 / GSTR-3B stands.
--
--   * gst_return_periods: one row per company, return type and period, created on the first transition. `status` is
--     open | prepared | filed (no row also means open). `snapshot` holds exactly what was prepared or filed (Q-GST-17 A).
--   * gst_return_period_events: append-only history (prepared, unprepared, filed, reopened), keeping the filed
--     snapshot when a filing is reopened.
--   * Forced RLS on both. gst_return_periods and gst_company_settings also get a firm SELECT branch (own firm's
--     actively engaged clients) so the practice board reads without entering each client. Events: company only.
--   * Reversible: see 0038_gst_return_periods.down.sql.
--> statement-breakpoint

CREATE TABLE gst_return_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  return_type text NOT NULL CHECK (return_type IN ('gstr1','gstr3b')),
  period text NOT NULL CHECK (period ~ '^\d{4}-((0[1-9]|1[0-2])|Q[1-4])$'),
  status text NOT NULL CHECK (status IN ('open','prepared','filed')),
  snapshot jsonb,
  snapshot_hash char(64),
  prepared_at timestamptz,
  prepared_by uuid REFERENCES users(id),
  filed_at timestamptz,
  filed_by uuid REFERENCES users(id),
  filed_on date,
  arn text CHECK (arn IS NULL OR arn ~ '^[A-Z0-9]{15}$'),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  setoff_voucher_id uuid,
  payment_voucher_id uuid,
  CHECK (status <> 'filed' OR (filed_on IS NOT NULL AND snapshot IS NOT NULL)),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, return_type, period),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, setoff_voucher_id) REFERENCES vouchers (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, payment_voucher_id) REFERENCES vouchers (company_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX gst_return_periods_board_idx ON gst_return_periods (company_id, period, return_type, status);
--> statement-breakpoint

CREATE TABLE gst_return_period_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  period_id uuid NOT NULL,
  FOREIGN KEY (company_id, period_id) REFERENCES gst_return_periods (company_id, id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('prepared','unprepared','filed','reopened')),
  snapshot_hash char(64),
  snapshot jsonb,
  reason text,
  actor_id uuid NOT NULL REFERENCES users(id),
  at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX gst_return_period_events_idx ON gst_return_period_events (company_id, period_id, at);
--> statement-breakpoint

-- Insert-only even for the table owner (same pattern as gst_rules, review_history).
CREATE FUNCTION gst_return_period_events_is_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'BKR04';
END $$;
--> statement-breakpoint
CREATE TRIGGER gst_return_period_events_append_only BEFORE UPDATE OR DELETE ON gst_return_period_events
  FOR EACH ROW EXECUTE FUNCTION gst_return_period_events_is_append_only();
--> statement-breakpoint

ALTER TABLE gst_return_periods ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_return_periods FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_return_periods_tenant_isolation ON gst_return_periods
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY gst_return_periods_firm_select ON gst_return_periods FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = gst_return_periods.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint

ALTER TABLE gst_return_period_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_return_period_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_return_period_events_tenant_isolation ON gst_return_period_events
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

CREATE POLICY gst_company_settings_firm_select ON gst_company_settings FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = gst_company_settings.company_id
         AND e.status = 'active'
    )
  );
