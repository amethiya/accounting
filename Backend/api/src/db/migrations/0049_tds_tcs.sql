-- T-4901 (M13): tax deducted (TDS) and collected (TCS) at source under the Income-tax Act, 2025 (in force 1 April 2026).
-- Rates and limits are data, effective-dated, seeded here and changed only by a later migration. An entry or deposit
-- never holds a status of its own: it is what its voucher is (draft, posted, voided, discarded).

CREATE TABLE tds_sections (
  code                text NOT NULL,
  kind                text NOT NULL CHECK (kind IN ('tds', 'tcs')),
  effective_from      date NOT NULL,
  sort_order          integer NOT NULL,
  name                text NOT NULL,
  statute_ref         text NOT NULL,
  old_section         text NOT NULL,
  rate                numeric(7,4) NOT NULL CHECK (rate > 0 AND rate <= 100),
  no_pan_floor        numeric(7,4) NOT NULL CHECK (no_pan_floor > 0 AND no_pan_floor <= 100),
  threshold_mode      text NOT NULL CHECK (threshold_mode IN ('none', 'aggregate', 'single_or_aggregate', 'monthly', 'excess', 'per_transaction')),
  threshold_single    numeric(18,2),
  threshold_aggregate numeric(18,2),
  payee_class         text NOT NULL DEFAULT 'any' CHECK (payee_class IN ('any', 'individual_huf', 'other')),
  PRIMARY KEY (code, effective_from),
  CHECK ((threshold_mode IN ('single_or_aggregate', 'per_transaction')) = (threshold_single IS NOT NULL)),
  CHECK ((threshold_mode IN ('aggregate', 'single_or_aggregate', 'monthly', 'excess')) = (threshold_aggregate IS NOT NULL))
);
--> statement-breakpoint
-- Sources: sections 393, 394 and 397(2) of the Act; codes from the Income-tax Rules, 2026 (Forms 140 and 143).
INSERT INTO tds_sections (code, kind, effective_from, sort_order, name, statute_ref, old_section, rate, no_pan_floor, threshold_mode, threshold_single, threshold_aggregate, payee_class) VALUES
  ('1023', 'tds', '2026-04-01', 10, 'Contract work: individual or HUF', '393(1) Sl. 6(i)', '194C', 1, 20, 'single_or_aggregate', 30000, 100000, 'individual_huf'),
  ('1024', 'tds', '2026-04-01', 11, 'Contract work: company, firm or other', '393(1) Sl. 6(i)', '194C', 2, 20, 'single_or_aggregate', 30000, 100000, 'other'),
  ('1027', 'tds', '2026-04-01', 20, 'Professional fees', '393(1) Sl. 6(iii)', '194J', 10, 20, 'aggregate', NULL, 50000, 'any'),
  ('1026', 'tds', '2026-04-01', 21, 'Technical services or call centre', '393(1) Sl. 6(iii)', '194J', 2, 20, 'aggregate', NULL, 50000, 'any'),
  ('1028', 'tds', '2026-04-01', 22, 'Fees to a director (not salary)', '393(1) Sl. 6(iii)', '194J', 10, 20, 'none', NULL, NULL, 'any'),
  ('1009', 'tds', '2026-04-01', 30, 'Rent of land, building or furniture', '393(1) Sl. 2(ii)', '194I', 10, 20, 'monthly', NULL, 50000, 'any'),
  ('1008', 'tds', '2026-04-01', 31, 'Rent of machinery or equipment', '393(1) Sl. 2(ii)', '194I', 2, 20, 'monthly', NULL, 50000, 'any'),
  ('1006', 'tds', '2026-04-01', 40, 'Commission or brokerage', '393(1) Sl. 1(ii)', '194H', 2, 20, 'aggregate', NULL, 20000, 'any'),
  ('1022', 'tds', '2026-04-01', 50, 'Interest (other than on securities)', '393(1) Sl. 5(iii)', '194A', 10, 20, 'aggregate', NULL, 10000, 'any'),
  ('1031', 'tds', '2026-04-01', 60, 'Purchase of goods (large buyers)', '393(1) Sl. 8(ii)', '194Q', 0.1, 5, 'excess', NULL, 5000000, 'any'),
  ('1067', 'tds', '2026-04-01', 70, 'Salary, interest or commission to a partner', '393(3) Sl. 7', '194T', 10, 20, 'aggregate', NULL, 20000, 'any'),
  ('1073', 'tcs', '2026-04-01', 10, 'Scrap', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1075', 'tcs', '2026-04-01', 20, 'Motor vehicle', '394(1)', '206C(1F)', 1, 5, 'per_transaction', 1000000, NULL, 'any'),
  ('1074', 'tcs', '2026-04-01', 30, 'Coal, lignite or iron ore', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1068', 'tcs', '2026-04-01', 40, 'Alcoholic liquor for human consumption', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1071', 'tcs', '2026-04-01', 50, 'Timber (not under a forest lease)', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1070', 'tcs', '2026-04-01', 51, 'Timber under a forest lease', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1072', 'tcs', '2026-04-01', 52, 'Other forest produce', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1069', 'tcs', '2026-04-01', 53, 'Tendu leaves', '394(1)', '206C(1)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1090', 'tcs', '2026-04-01', 60, 'Parking lot lease or licence', '394(1)', '206C(1C)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1091', 'tcs', '2026-04-01', 61, 'Toll plaza lease or licence', '394(1)', '206C(1C)', 2, 5, 'none', NULL, NULL, 'any'),
  ('1092', 'tcs', '2026-04-01', 62, 'Mine or quarry lease or licence', '394(1)', '206C(1C)', 2, 5, 'none', NULL, NULL, 'any');
--> statement-breakpoint

CREATE TABLE tds_settings (
  company_id              uuid PRIMARY KEY REFERENCES companies(id),
  tan                     text CHECK (tan ~ '^[A-Z]{4}[0-9]{5}[A-Z]$'),
  responsible_name        text,
  responsible_designation text,
  version                 integer NOT NULL DEFAULT 1,
  created_by              uuid NOT NULL REFERENCES users(id),
  updated_by              uuid NOT NULL REFERENCES users(id),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

-- Which kind of payment (or sale) a party is normally paid for. No row = nothing chosen yet.
CREATE TABLE tds_party_profiles (
  company_id   uuid NOT NULL REFERENCES companies(id),
  party_id     uuid NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('tds', 'tcs')),
  section_code text NOT NULL,
  created_by   uuid NOT NULL REFERENCES users(id),
  updated_by   uuid NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, party_id, kind),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id)
);
--> statement-breakpoint

CREATE TABLE tds_entries (
  id                 uuid PRIMARY KEY,
  company_id         uuid NOT NULL REFERENCES companies(id),
  kind               text NOT NULL CHECK (kind IN ('tds', 'tcs')),
  party_id           uuid NOT NULL,
  party_name         text NOT NULL,
  party_pan          text,
  section_code       text NOT NULL,
  source_type        text NOT NULL CHECK (source_type IN ('purchase_bill', 'expense', 'sales_invoice', 'manual')),
  source_id          uuid,
  source_number      text,
  deduction_date     date NOT NULL CHECK (deduction_date >= DATE '2026-04-01'),
  base_amount        numeric(18,2) NOT NULL CHECK (base_amount > 0),
  rate               numeric(7,4) NOT NULL CHECK (rate >= 0 AND rate <= 100),
  rate_reason        text NOT NULL CHECK (rate_reason IN ('standard', 'no_pan', 'lower_certificate')),
  certificate_number text,
  tax_amount         numeric(18,2) NOT NULL CHECK (tax_amount > 0),
  note               text,
  voucher_id         uuid NOT NULL,
  client_ref         uuid NOT NULL,
  created_by         uuid NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, client_ref),
  UNIQUE (voucher_id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  CHECK ((source_type = 'manual') = (source_id IS NULL)),
  CHECK ((rate_reason = 'lower_certificate') = (certificate_number IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX tds_entries_period_idx ON tds_entries (company_id, kind, deduction_date);
--> statement-breakpoint
CREATE INDEX tds_entries_source_idx ON tds_entries (company_id, source_type, source_id) WHERE source_id IS NOT NULL;
--> statement-breakpoint

-- "No tax on this one": a document a person has decided is not covered.
CREATE TABLE tds_exclusions (
  company_id  uuid NOT NULL REFERENCES companies(id),
  kind        text NOT NULL CHECK (kind IN ('tds', 'tcs')),
  source_type text NOT NULL CHECK (source_type IN ('purchase_bill', 'expense', 'sales_invoice')),
  source_id   uuid NOT NULL,
  reason      text NOT NULL CHECK (reason IN ('not_covered', 'declaration', 'exempt_party', 'already_deducted', 'other')),
  note        text,
  created_by  uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, kind, source_type, source_id)
);
--> statement-breakpoint

CREATE TABLE tds_deposits (
  id             uuid PRIMARY KEY,
  company_id     uuid NOT NULL REFERENCES companies(id),
  kind           text NOT NULL CHECK (kind IN ('tds', 'tcs')),
  deposit_date   date NOT NULL,
  tax_total      numeric(18,2) NOT NULL CHECK (tax_total > 0),
  interest       numeric(18,2) NOT NULL DEFAULT 0 CHECK (interest >= 0),
  fee            numeric(18,2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  bank_ledger_id uuid NOT NULL,
  bsr_code       text CHECK (bsr_code ~ '^[0-9]{7}$'),
  challan_serial text CHECK (challan_serial ~ '^[0-9]{1,5}$'),
  voucher_id     uuid NOT NULL,
  client_ref     uuid NOT NULL,
  created_by     uuid NOT NULL REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid REFERENCES users(id),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, client_ref),
  UNIQUE (voucher_id),
  FOREIGN KEY (company_id, bank_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id)
);
--> statement-breakpoint
CREATE INDEX tds_deposits_period_idx ON tds_deposits (company_id, kind, deposit_date);
--> statement-breakpoint
CREATE TABLE tds_deposit_entries (
  company_id uuid NOT NULL REFERENCES companies(id),
  deposit_id uuid NOT NULL,
  entry_id   uuid NOT NULL,
  PRIMARY KEY (deposit_id, entry_id),
  FOREIGN KEY (company_id, deposit_id) REFERENCES tds_deposits (company_id, id),
  FOREIGN KEY (company_id, entry_id) REFERENCES tds_entries (company_id, id)
);
--> statement-breakpoint
CREATE INDEX tds_deposit_entries_entry_idx ON tds_deposit_entries (company_id, entry_id);
--> statement-breakpoint

-- ------------------------------------------------------------------ grants
-- Recorded tax is never rewritten or removed; a mistake is cancelled through its voucher. Only the challan numbers,
-- which arrive after the payment, can be filled in on a deposit.
REVOKE INSERT, UPDATE, DELETE ON tds_sections FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON tds_settings FROM books_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON tds_entries, tds_deposits, tds_deposit_entries FROM books_app;
--> statement-breakpoint
GRANT UPDATE (bsr_code, challan_serial, updated_by, updated_at) ON tds_deposits TO books_app;
--> statement-breakpoint
REVOKE UPDATE ON tds_exclusions FROM books_app;
--> statement-breakpoint

-- ------------------------------------------------------------------------ RLS
ALTER TABLE tds_sections ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_sections FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_sections_read ON tds_sections FOR SELECT USING (true);
--> statement-breakpoint

ALTER TABLE tds_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_settings_tenant_isolation ON tds_settings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE tds_party_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_party_profiles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_party_profiles_tenant_isolation ON tds_party_profiles
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE tds_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_entries_tenant_isolation ON tds_entries
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE tds_exclusions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_exclusions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_exclusions_tenant_isolation ON tds_exclusions
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE tds_deposits ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_deposits FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_deposits_tenant_isolation ON tds_deposits
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE tds_deposit_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_deposit_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_deposit_entries_tenant_isolation ON tds_deposit_entries
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
