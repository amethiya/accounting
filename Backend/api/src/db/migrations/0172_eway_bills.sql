-- T-6706: e-way bill details, the addresses goods leave from, and transporters. Nothing here talks to the government portal.
-- One live row per invoice or challan; a cancelled one stays with its reason.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE eway_places (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  address text NOT NULL,
  place text NOT NULL,
  pincode text NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  state_code char(2) NOT NULL,
  registered boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX eway_places_name_uq ON eway_places (company_id, lower(name));
--> statement-breakpoint
CREATE UNIQUE INDEX eway_places_default_uq ON eway_places (company_id) WHERE is_default;
--> statement-breakpoint
CREATE TABLE eway_transporters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  transporter_id text NOT NULL,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX eway_transporters_name_uq ON eway_transporters (company_id, lower(name));
--> statement-breakpoint
CREATE TABLE eway_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  own_state_limit numeric(18,2) CHECK (own_state_limit >= 0),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE eway_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL REFERENCES sales_documents(id) ON DELETE RESTRICT,
  place_id uuid NOT NULL REFERENCES eway_places(id) ON DELETE RESTRICT,
  to_address text NOT NULL,
  to_place text NOT NULL,
  to_pincode text NOT NULL CHECK (to_pincode ~ '^[1-9][0-9]{5}$'),
  to_state_code char(2) NOT NULL,
  reason text,
  reason_text text,
  mode text NOT NULL CHECK (mode IN ('road', 'rail', 'air', 'ship')),
  distance_km integer NOT NULL CHECK (distance_km >= 0),
  transporter_id uuid REFERENCES eway_transporters(id) ON DELETE RESTRICT,
  transport_doc_number text,
  transport_doc_date date,
  vehicle_number text,
  over_dimensional boolean NOT NULL DEFAULT false,
  number text CHECK (number ~ '^[0-9]{12}$'),
  date date,
  valid_until date,
  file_made_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((number IS NULL) = (date IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX eway_bills_live_uq ON eway_bills (company_id, document_id) WHERE cancelled_at IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX eway_bills_number_uq ON eway_bills (company_id, number) WHERE number IS NOT NULL;
--> statement-breakpoint
ALTER TABLE eway_places ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE eway_places FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY eway_places_tenant ON eway_places USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON eway_places TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON eway_places FROM books_app;
--> statement-breakpoint
ALTER TABLE eway_transporters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE eway_transporters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY eway_transporters_tenant ON eway_transporters USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON eway_transporters TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON eway_transporters FROM books_app;
--> statement-breakpoint
ALTER TABLE eway_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE eway_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY eway_settings_tenant ON eway_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON eway_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON eway_settings FROM books_app;
--> statement-breakpoint
ALTER TABLE eway_bills ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE eway_bills FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY eway_bills_tenant ON eway_bills USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON eway_bills TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON eway_bills FROM books_app;
--> statement-breakpoint
-- The limit joins the platform's GST rules on a server that already has them; a new server gets it from the seed.
INSERT INTO gst_rules (key, effective_from, value, note, created_by)
SELECT 'eway_bill_threshold', '2018-04-01', '50000.00', 'E-way bill needed for goods worth more than Rs 50,000 (rule 138(1) CGST Rules).', created_by
  FROM gst_rules ORDER BY created_at LIMIT 1
ON CONFLICT (key, effective_from) DO NOTHING;
