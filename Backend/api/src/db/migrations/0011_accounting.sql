-- T-0801 — Accounting: the voucher engine's schema (M3, build step 08).
--
-- NUMBERING: the ticket calls this `0013_accounting`; 0010 was the last free
-- index when it was built, so it is 0011. Later tickets renumber.
--
-- What this adds (decisions D1-D18 of docs/tickets/T-0801-accounting-schema-engine.md):
--   * enums voucher_type / voucher_status / fy_status
--   * Masters touch-points: ledger_groups.system_key (stable group identity),
--     UNIQUE (company_id, id) on ledgers (composite FK target), non-negative
--     CHECKs on opening balances and item rates/quantities (Q-ACC-01 A)
--   * accounting_settings, financial_years, number_series, vouchers,
--     voucher_lines, voucher_versions, and the posted_voucher_lines view
--   * the database-level guards: deferred balance trigger (BKA01), period lock
--     (BKA02), immutability / no delete (BKA03), books start (BKA04), FY
--     mismatch (BKA05), FY start-month lock (BKA06), books-start lock (BKA07)
--   * forced RLS on the six tables (the 0006 pattern), no DELETE grant
--
-- Money is NUMERIC(18,2), never float (HANDOFF §9.7). Posted vouchers are
-- never deleted or edited in place (HANDOFF §9.10): lines are superseded, the
-- edit log (voucher_versions) is insert-only.
--
-- The migration runs as the table owner; RLS is FORCEd, so the backfills below
-- widen the session to platform scope for this transaction and reset it at the
-- end (never leave it set: the migrator shares one transaction).

SELECT set_config('app.scope_type', 'platform', true);
--> statement-breakpoint

-- --------------------------------------------------------------------- enums

CREATE TYPE voucher_type   AS ENUM ('journal','payment','receipt','contra','sales','purchase','debit_note','credit_note');
--> statement-breakpoint
CREATE TYPE voucher_status AS ENUM ('draft','posted','voided','discarded');
--> statement-breakpoint
CREATE TYPE fy_status      AS ENUM ('open','closed');
--> statement-breakpoint

-- ------------------------------------------------ Q-ACC-01 A pre-check (no silent re-interpretation)

DO $$
DECLARE
  neg_ledgers bigint;
  neg_items   bigint;
BEGIN
  SELECT count(*) INTO neg_ledgers FROM ledgers WHERE opening_balance < 0;
  SELECT count(*) INTO neg_items FROM items
   WHERE sale_rate < 0 OR purchase_rate < 0 OR opening_stock < 0 OR opening_stock_rate < 0 OR reorder_level < 0;
  IF neg_ledgers > 0 OR neg_items > 0 THEN
    RAISE EXCEPTION 'T-0801 / Q-ACC-01 A: % ledger(s) have a negative opening balance and % item(s) have a negative rate or quantity. Fix them (use the Dr/Cr side) and re-run.', neg_ledgers, neg_items;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE ledgers ADD CONSTRAINT ledgers_opening_nonneg CHECK (opening_balance >= 0);
--> statement-breakpoint
ALTER TABLE items ADD CONSTRAINT items_amounts_nonneg
  CHECK (sale_rate >= 0 AND purchase_rate >= 0 AND opening_stock >= 0 AND opening_stock_rate >= 0 AND reorder_level >= 0);
--> statement-breakpoint
CREATE UNIQUE INDEX ledgers_company_id_key ON ledgers (company_id, id);
--> statement-breakpoint

-- ------------------------------------------- ledger_groups.system_key (D11)
--
-- A system group may be renamed by users, so its name is not an identity.
-- Backfill: (1) by default name; (2) by elimination for a renamed group - a
-- system group is matched to the one default key that is still missing under
-- the same parent and with the same nature, when exactly one of each is left.

ALTER TABLE ledger_groups ADD COLUMN system_key text;
--> statement-breakpoint
CREATE TEMP TABLE _t0801_group_keys (key text PRIMARY KEY, name text NOT NULL, parent_key text, nature ledger_nature NOT NULL);
--> statement-breakpoint
INSERT INTO _t0801_group_keys (key, name, parent_key, nature) VALUES
  ('capital_account',      'Capital Account',          NULL,                  'liability'),
  ('loans_liability',      'Loans (Liability)',        NULL,                  'liability'),
  ('current_liabilities',  'Current Liabilities',      NULL,                  'liability'),
  ('fixed_assets',         'Fixed Assets',             NULL,                  'asset'),
  ('investments',          'Investments',              NULL,                  'asset'),
  ('current_assets',       'Current Assets',           NULL,                  'asset'),
  ('suspense',             'Suspense Account',         NULL,                  'asset'),
  ('sales_accounts',       'Sales Accounts',           NULL,                  'income'),
  ('direct_income',        'Direct Income',            NULL,                  'income'),
  ('indirect_income',      'Indirect Income',          NULL,                  'income'),
  ('purchase_accounts',    'Purchase Accounts',        NULL,                  'expense'),
  ('direct_expenses',      'Direct Expenses',          NULL,                  'expense'),
  ('indirect_expenses',    'Indirect Expenses',        NULL,                  'expense'),
  ('reserves_surplus',     'Reserves & Surplus',       'capital_account',     'liability'),
  ('secured_loans',        'Secured Loans',            'loans_liability',     'liability'),
  ('unsecured_loans',      'Unsecured Loans',          'loans_liability',     'liability'),
  ('bank_od_cc',           'Bank OD / CC Accounts',    'loans_liability',     'liability'),
  ('sundry_creditors',     'Sundry Creditors',         'current_liabilities', 'liability'),
  ('duties_taxes',         'Duties & Taxes',           'current_liabilities', 'liability'),
  ('provisions',           'Provisions',               'current_liabilities', 'liability'),
  ('stock_in_hand',        'Stock-in-Hand',            'current_assets',      'asset'),
  ('sundry_debtors',       'Sundry Debtors',           'current_assets',      'asset'),
  ('cash_in_hand',         'Cash-in-Hand',             'current_assets',      'asset'),
  ('bank_accounts',        'Bank Accounts',            'current_assets',      'asset'),
  ('loans_advances_asset', 'Loans & Advances (Asset)', 'current_assets',      'asset'),
  ('deposits_asset',       'Deposits (Asset)',         'current_assets',      'asset');
--> statement-breakpoint
UPDATE ledger_groups g SET system_key = k.key
  FROM _t0801_group_keys k
 WHERE g.is_system AND lower(g.name) = lower(k.name);
--> statement-breakpoint
DO $$
BEGIN
  FOR i IN 1..3 LOOP
    WITH unmatched AS (
      SELECT g.id, g.company_id, p.system_key AS pkey, g.nature
        FROM ledger_groups g LEFT JOIN ledger_groups p ON p.id = g.parent_id
       WHERE g.is_system AND g.system_key IS NULL
    ), missing AS (
      SELECT c.id AS company_id, k.key, k.parent_key, k.nature
        FROM companies c CROSS JOIN _t0801_group_keys k
       WHERE NOT EXISTS (SELECT 1 FROM ledger_groups x WHERE x.company_id = c.id AND x.system_key = k.key)
    ), pairs AS (
      SELECT u.id, m.key
        FROM unmatched u
        JOIN missing m ON m.company_id = u.company_id AND m.nature = u.nature AND m.parent_key IS NOT DISTINCT FROM u.pkey
       WHERE (SELECT count(*) FROM unmatched u2
               WHERE u2.company_id = u.company_id AND u2.nature = u.nature AND u2.pkey IS NOT DISTINCT FROM u.pkey) = 1
         AND (SELECT count(*) FROM missing m2
               WHERE m2.company_id = m.company_id AND m2.nature = m.nature AND m2.parent_key IS NOT DISTINCT FROM m.parent_key) = 1
    )
    UPDATE ledger_groups g SET system_key = p.key FROM pairs p WHERE g.id = p.id;
  END LOOP;
END $$;
--> statement-breakpoint
DROP TABLE _t0801_group_keys;
--> statement-breakpoint
-- AC 1: every system group must end with its key. Elimination cannot decide
-- when two sibling groups of the same nature were both renamed; refuse loudly
-- rather than leave a NULL key (Masters would then fail to find, or would
-- re-create, the group, and a renamed cash group would stop counting as cash).
DO $$
DECLARE
  v_list text;
BEGIN
  SELECT string_agg(format('%s in company %s', g.name, g.company_id), '; ')
    INTO v_list
    FROM ledger_groups g WHERE g.is_system AND g.system_key IS NULL;
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'T-0801 / D11: these renamed system ledger groups could not be matched to a system key: %. Rename them back to their default names and re-run.', v_list;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX ledger_groups_company_system_key ON ledger_groups (company_id, system_key) WHERE system_key IS NOT NULL;
--> statement-breakpoint

-- ------------------------------------------------------ accounting_settings (D7)

CREATE TABLE accounting_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  books_start_date date NOT NULL,
  locked_through date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);
--> statement-breakpoint
-- Existing companies: books start at the start of the FY containing today.
INSERT INTO accounting_settings (company_id, books_start_date)
SELECT c.id,
       CASE WHEN current_date >= make_date(extract(year FROM current_date)::int, c.financial_year_start_month, 1)
            THEN make_date(extract(year FROM current_date)::int, c.financial_year_start_month, 1)
            ELSE make_date(extract(year FROM current_date)::int - 1, c.financial_year_start_month, 1)
       END
  FROM companies c;
--> statement-breakpoint

-- -------------------------------------------------------------- financial_years (D6)

CREATE TABLE financial_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  start_date date NOT NULL,
  end_date date NOT NULL,
  label text NOT NULL,
  status fy_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date = (start_date + interval '1 year' - interval '1 day')::date),
  UNIQUE (company_id, start_date),
  UNIQUE (company_id, id)
);
--> statement-breakpoint

-- ------------------------------------------------------------- number_series (D14)

CREATE TABLE number_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  financial_year_id uuid NOT NULL,
  series_key text NOT NULL,
  prefix text NOT NULL,
  next_value bigint NOT NULL DEFAULT 1 CHECK (next_value >= 1),
  pad_width smallint NOT NULL DEFAULT 5 CHECK (pad_width BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  UNIQUE (company_id, financial_year_id, series_key)
);
--> statement-breakpoint

-- ------------------------------------------------------------------- vouchers

CREATE TABLE vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  financial_year_id uuid NOT NULL,
  voucher_type voucher_type NOT NULL,
  status voucher_status NOT NULL DEFAULT 'draft',
  voucher_date date NOT NULL,
  number text,
  number_seq bigint,
  series_key text,
  narration text CHECK (char_length(narration) <= 1000),
  reference text CHECK (char_length(reference) <= 100),
  reference_date date,
  version integer NOT NULL DEFAULT 1,
  source_module text NOT NULL DEFAULT 'accounting',
  source_type text,
  source_id uuid,
  source_group_id uuid,
  reverses_voucher_id uuid,
  idempotency_key text,
  idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  posted_by uuid REFERENCES users(id),
  posted_at timestamptz,
  approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id),
  voided_at timestamptz,
  void_reason text,
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, reverses_voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id),
  CHECK ((status IN ('posted','voided')) = (number IS NOT NULL)),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL AND void_reason IS NOT NULL)),
  CHECK ((source_type IS NULL) = (source_id IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX vouchers_company_number_key ON vouchers (company_id, number) WHERE number IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX vouchers_live_source_key ON vouchers (company_id, source_type, source_id) WHERE status = 'posted' AND source_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX vouchers_live_reversal_key ON vouchers (company_id, reverses_voucher_id) WHERE status = 'posted' AND reverses_voucher_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX vouchers_idempotency_key ON vouchers (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint
CREATE INDEX vouchers_company_posted_date_idx ON vouchers (company_id, voucher_date, id) WHERE status = 'posted';
--> statement-breakpoint
CREATE INDEX vouchers_company_status_type_idx ON vouchers (company_id, status, voucher_type);
--> statement-breakpoint
CREATE INDEX vouchers_company_source_group_idx ON vouchers (company_id, source_group_id) WHERE source_group_id IS NOT NULL;
--> statement-breakpoint

-- ------------------------------------------------------------- voucher_lines (D2, D4, D5)

CREATE TABLE voucher_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  voucher_id uuid NOT NULL,
  voucher_version integer NOT NULL,
  line_no smallint NOT NULL,
  ledger_id uuid NOT NULL,
  debit numeric(18,2) NOT NULL DEFAULT 0,
  credit numeric(18,2) NOT NULL DEFAULT 0,
  line_narration text CHECK (char_length(line_narration) <= 500),
  -- 2026-08-26 decision: nullable now; the FKs are added by M33 (projects) / M21 (cost centres).
  project_id uuid,
  cost_centre_id uuid,
  superseded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  CHECK (debit >= 0 AND credit >= 0 AND ((debit > 0) <> (credit > 0)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX voucher_lines_current_line_key ON voucher_lines (voucher_id, line_no) WHERE superseded_at IS NULL;
--> statement-breakpoint
CREATE INDEX voucher_lines_company_ledger_idx ON voucher_lines (company_id, ledger_id) WHERE superseded_at IS NULL;
--> statement-breakpoint

-- --------------------------------------------------------- voucher_versions (D15)

CREATE TABLE voucher_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  voucher_id uuid NOT NULL,
  version integer NOT NULL,
  event text NOT NULL CHECK (event IN ('posted','edited','voided','reversed')),
  snapshot jsonb NOT NULL,
  reason text,
  actor_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (voucher_id, version, event)
);
--> statement-breakpoint

-- ------------------------------------------------------------------- the view (D2)

CREATE VIEW posted_voucher_lines WITH (security_invoker = true) AS
  SELECT l.company_id, l.voucher_id, v.voucher_type, v.voucher_date, v.number, v.financial_year_id,
         l.ledger_id, l.debit, l.credit, l.line_no, l.line_narration, l.project_id, l.cost_centre_id
    FROM voucher_lines l
    JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
   WHERE v.status = 'posted' AND l.superseded_at IS NULL;
--> statement-breakpoint

-- ------------------------------------------------------------- trigger functions
--
-- Every function pins search_path. SQLSTATEs (custom class BK):
--   BKA01 unbalanced / too few lines   BKA02 period locked
--   BKA03 immutable / bad transition   BKA04 before books start
--   BKA05 FY mismatch or closed        BKA06 FY start month locked
--   BKA07 books start date locked
-- DETAIL carries the data the service needs to build the typed error.

-- BKA01 (D3): a posted voucher has >= 2 current lines, SUM(debit) = SUM(credit), total > 0.
-- Used by two DEFERRABLE INITIALLY DEFERRED constraint triggers; the service
-- fires them early with SET CONSTRAINTS ... IMMEDIATE.
--
-- A deferred trigger fires at COMMIT (or SET CONSTRAINTS) under whatever
-- session variables are set THEN, and this function is not SECURITY DEFINER,
-- so RLS applies to its reads. Without the widening below, a session that
-- switched `app.company_id` before COMMIT made the voucher invisible here and
-- an unbalanced posted voucher committed (reviewer finding, T-0801). The
-- lookup therefore runs at platform scope (which grants nothing: any session
-- may set app.scope_type itself) and the previous scope is restored before
-- returning or raising. The current status is re-read rather than taken from
-- NEW, so a voucher voided later in the same transaction is judged as it is.
CREATE FUNCTION accounting_check_balance() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_status voucher_status;
  v_cnt bigint;
  v_debit numeric;
  v_credit numeric;
  v_prev text;
BEGIN
  IF TG_TABLE_NAME = 'vouchers' THEN
    v_id := NEW.id;
  ELSE
    v_id := NEW.voucher_id;
  END IF;
  v_prev := COALESCE(current_setting('app.scope_type', true), '');
  PERFORM set_config('app.scope_type', 'platform', true);
  SELECT status INTO v_status FROM vouchers WHERE id = v_id;
  SELECT count(*), COALESCE(sum(debit), 0), COALESCE(sum(credit), 0)
    INTO v_cnt, v_debit, v_credit
    FROM voucher_lines WHERE voucher_id = v_id AND superseded_at IS NULL;
  PERFORM set_config('app.scope_type', v_prev, true);
  IF v_status IS DISTINCT FROM 'posted' THEN
    RETURN NULL;
  END IF;
  IF v_cnt < 2 OR v_debit <> v_credit OR v_debit <= 0 THEN
    RAISE EXCEPTION 'voucher % is not balanced: % line(s), debit %, credit % (HANDOFF §9.1)', v_id, v_cnt, v_debit, v_credit
      USING ERRCODE = 'BKA01', DETAIL = v_debit::text || '|' || v_credit::text || '|' || v_cnt::text;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint

CREATE FUNCTION accounting_vouchers_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_lock date;
BEGIN
  SELECT locked_through INTO v_lock FROM accounting_settings WHERE company_id = NEW.company_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'posted') THEN
      RAISE EXCEPTION 'a voucher can only be inserted as draft or posted' USING ERRCODE = 'BKA03';
    END IF;
    IF NEW.status = 'posted' AND v_lock IS NOT NULL AND NEW.voucher_date <= v_lock THEN
      RAISE EXCEPTION 'books are locked through %', v_lock USING ERRCODE = 'BKA02', DETAIL = v_lock::text;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id THEN
    RAISE EXCEPTION 'a voucher''s id and company never change' USING ERRCODE = 'BKA03';
  END IF;
  IF OLD.status IN ('voided', 'discarded') THEN
    RAISE EXCEPTION 'a % voucher is immutable', OLD.status USING ERRCODE = 'BKA03';
  END IF;
  IF NOT (
       (OLD.status = 'draft'  AND NEW.status IN ('draft', 'posted', 'discarded'))
    OR (OLD.status = 'posted' AND NEW.status IN ('posted', 'voided'))
  ) THEN
    RAISE EXCEPTION 'voucher status cannot go from % to %', OLD.status, NEW.status USING ERRCODE = 'BKA03';
  END IF;
  IF OLD.status = 'posted' THEN
    IF NEW.voucher_type <> OLD.voucher_type
       OR NEW.number IS DISTINCT FROM OLD.number
       OR NEW.number_seq IS DISTINCT FROM OLD.number_seq
       OR NEW.series_key IS DISTINCT FROM OLD.series_key
       OR NEW.source_module <> OLD.source_module
       OR NEW.source_type IS DISTINCT FROM OLD.source_type
       OR NEW.source_id IS DISTINCT FROM OLD.source_id
       OR NEW.source_group_id IS DISTINCT FROM OLD.source_group_id
       OR NEW.financial_year_id <> OLD.financial_year_id
       OR NEW.reverses_voucher_id IS DISTINCT FROM OLD.reverses_voucher_id
       OR NEW.created_by <> OLD.created_by THEN
      RAISE EXCEPTION 'type, number, source and financial year of a posted voucher are immutable' USING ERRCODE = 'BKA03';
    END IF;
    IF NEW.status = 'posted' AND NEW.version <> OLD.version + 1 THEN
      RAISE EXCEPTION 'editing a posted voucher must bump its version by one' USING ERRCODE = 'BKA03';
    END IF;
  END IF;

  -- Period lock: any change that touches a posted voucher, old or new date.
  IF v_lock IS NOT NULL THEN
    IF (OLD.status = 'posted' AND OLD.voucher_date <= v_lock)
       OR (NEW.status = 'posted' AND NEW.voucher_date <= v_lock) THEN
      RAISE EXCEPTION 'books are locked through %', v_lock USING ERRCODE = 'BKA02', DETAIL = v_lock::text;
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE FUNCTION accounting_vouchers_date_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  fy financial_years%ROWTYPE;
  v_books date;
BEGIN
  SELECT * INTO fy FROM financial_years WHERE company_id = NEW.company_id AND id = NEW.financial_year_id;
  IF NOT FOUND OR NEW.voucher_date < fy.start_date OR NEW.voucher_date > fy.end_date OR fy.status <> 'open' THEN
    RAISE EXCEPTION 'voucher date % is outside its (open) financial year', NEW.voucher_date
      USING ERRCODE = 'BKA05', DETAIL = COALESCE(fy.label, '');
  END IF;
  SELECT books_start_date INTO v_books FROM accounting_settings WHERE company_id = NEW.company_id;
  IF v_books IS NOT NULL AND NEW.voucher_date < v_books THEN
    RAISE EXCEPTION 'voucher date % is before the books start date %', NEW.voucher_date, v_books
      USING ERRCODE = 'BKA04', DETAIL = v_books::text;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE FUNCTION accounting_voucher_lines_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status voucher_status;
  v_date date;
  v_lock date;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- The only permitted change: superseded_at, from NULL.
    IF OLD.superseded_at IS NOT NULL
       OR NEW.superseded_at IS NULL
       OR NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id OR NEW.voucher_id <> OLD.voucher_id
       OR NEW.voucher_version <> OLD.voucher_version OR NEW.line_no <> OLD.line_no OR NEW.ledger_id <> OLD.ledger_id
       OR NEW.debit <> OLD.debit OR NEW.credit <> OLD.credit
       OR NEW.line_narration IS DISTINCT FROM OLD.line_narration
       OR NEW.project_id IS DISTINCT FROM OLD.project_id
       OR NEW.cost_centre_id IS DISTINCT FROM OLD.cost_centre_id
       OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'voucher lines are never updated; they are superseded (HANDOFF §9.10)' USING ERRCODE = 'BKA03';
    END IF;
  END IF;

  SELECT status, voucher_date INTO v_status, v_date FROM vouchers WHERE company_id = NEW.company_id AND id = NEW.voucher_id;
  IF TG_OP = 'INSERT' AND v_status NOT IN ('draft', 'posted') THEN
    RAISE EXCEPTION 'lines can only be added to a draft or posted voucher' USING ERRCODE = 'BKA03';
  END IF;
  IF v_status = 'posted' THEN
    SELECT locked_through INTO v_lock FROM accounting_settings WHERE company_id = NEW.company_id;
    IF v_lock IS NOT NULL AND v_date <= v_lock THEN
      RAISE EXCEPTION 'books are locked through %', v_lock USING ERRCODE = 'BKA02', DETAIL = v_lock::text;
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE FUNCTION accounting_no_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% rows are never deleted (HANDOFF §9.10): void or reverse instead', TG_TABLE_NAME USING ERRCODE = 'BKA03';
END $$;
--> statement-breakpoint

CREATE FUNCTION accounting_voucher_versions_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'voucher_versions is insert-only (Companies Act Rule 3(1) proviso)' USING ERRCODE = 'BKA03';
END $$;
--> statement-breakpoint

-- D8: opening balances are frozen once the period lock reaches the books start date.
CREATE FUNCTION accounting_ledgers_opening_lock_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_lock date;
  v_books date;
  v_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_changed := NEW.opening_balance <> 0;
  ELSE
    v_changed := NEW.opening_balance <> OLD.opening_balance OR NEW.opening_dr_cr <> OLD.opening_dr_cr;
  END IF;
  IF NOT v_changed THEN
    RETURN NEW;
  END IF;
  SELECT locked_through, books_start_date INTO v_lock, v_books FROM accounting_settings WHERE company_id = NEW.company_id;
  IF v_lock IS NOT NULL AND v_lock >= v_books THEN
    RAISE EXCEPTION 'opening balances are locked: books are locked through %', v_lock USING ERRCODE = 'BKA02', DETAIL = v_lock::text;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

-- D6: the FY start month cannot change once the company has a financial year.
-- The check must see the company's rows whoever is writing (a partner-scope
-- session cannot see another company's rows through RLS), so the lookup runs
-- with the scope momentarily widened inside this trigger only.
CREATE FUNCTION accounting_companies_fy_month_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_prev text;
  v_has boolean;
BEGIN
  IF NEW.financial_year_start_month IS NOT DISTINCT FROM OLD.financial_year_start_month THEN
    RETURN NEW;
  END IF;
  v_prev := COALESCE(current_setting('app.scope_type', true), '');
  PERFORM set_config('app.scope_type', 'platform', true);
  SELECT EXISTS (SELECT 1 FROM financial_years WHERE company_id = NEW.id) INTO v_has;
  PERFORM set_config('app.scope_type', v_prev, true);
  IF v_has THEN
    RAISE EXCEPTION 'the financial year start month cannot change once financial years exist' USING ERRCODE = 'BKA06';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

-- D7: the books start date is frozen once any voucher has been posted (or voided).
CREATE FUNCTION accounting_settings_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.company_id <> OLD.company_id THEN
    RAISE EXCEPTION 'accounting settings belong to one company' USING ERRCODE = 'BKA03';
  END IF;
  IF NEW.books_start_date <> OLD.books_start_date
     AND EXISTS (SELECT 1 FROM vouchers WHERE company_id = NEW.company_id AND status IN ('posted', 'voided')) THEN
    RAISE EXCEPTION 'the books start date cannot change once a voucher has been posted' USING ERRCODE = 'BKA07';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

-- ------------------------------------------------------------------- triggers

CREATE CONSTRAINT TRIGGER accounting_balance_lines
  AFTER INSERT OR UPDATE ON voucher_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION accounting_check_balance();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER accounting_balance_vouchers
  AFTER INSERT OR UPDATE OF status ON vouchers
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION accounting_check_balance();
--> statement-breakpoint
CREATE TRIGGER vouchers_guard
  BEFORE INSERT OR UPDATE ON vouchers
  FOR EACH ROW EXECUTE FUNCTION accounting_vouchers_guard();
--> statement-breakpoint
CREATE TRIGGER vouchers_date_guard
  BEFORE INSERT OR UPDATE ON vouchers
  FOR EACH ROW WHEN (NEW.status = 'posted') EXECUTE FUNCTION accounting_vouchers_date_guard();
--> statement-breakpoint
CREATE TRIGGER voucher_lines_guard
  BEFORE INSERT OR UPDATE ON voucher_lines
  FOR EACH ROW EXECUTE FUNCTION accounting_voucher_lines_guard();
--> statement-breakpoint
CREATE TRIGGER accounting_no_delete BEFORE DELETE ON vouchers FOR EACH ROW EXECUTE FUNCTION accounting_no_delete();
--> statement-breakpoint
CREATE TRIGGER accounting_no_delete BEFORE DELETE ON voucher_lines FOR EACH ROW EXECUTE FUNCTION accounting_no_delete();
--> statement-breakpoint
CREATE TRIGGER accounting_no_delete BEFORE DELETE ON voucher_versions FOR EACH ROW EXECUTE FUNCTION accounting_no_delete();
--> statement-breakpoint
CREATE TRIGGER accounting_no_delete BEFORE DELETE ON financial_years FOR EACH ROW EXECUTE FUNCTION accounting_no_delete();
--> statement-breakpoint
CREATE TRIGGER accounting_no_delete BEFORE DELETE ON number_series FOR EACH ROW EXECUTE FUNCTION accounting_no_delete();
--> statement-breakpoint
CREATE TRIGGER accounting_no_delete BEFORE DELETE ON accounting_settings FOR EACH ROW EXECUTE FUNCTION accounting_no_delete();
--> statement-breakpoint
CREATE TRIGGER voucher_versions_append_only
  BEFORE UPDATE ON voucher_versions
  FOR EACH ROW EXECUTE FUNCTION accounting_voucher_versions_append_only();
--> statement-breakpoint
CREATE TRIGGER ledgers_opening_lock_guard
  BEFORE INSERT OR UPDATE OF opening_balance, opening_dr_cr ON ledgers
  FOR EACH ROW EXECUTE FUNCTION accounting_ledgers_opening_lock_guard();
--> statement-breakpoint
CREATE TRIGGER companies_fy_month_guard
  BEFORE UPDATE OF financial_year_start_month ON companies
  FOR EACH ROW EXECUTE FUNCTION accounting_companies_fy_month_guard();
--> statement-breakpoint
CREATE TRIGGER accounting_settings_guard
  BEFORE UPDATE ON accounting_settings
  FOR EACH ROW EXECUTE FUNCTION accounting_settings_guard();
--> statement-breakpoint

-- --------------------------------------------------------------------- grants

REVOKE DELETE ON vouchers, voucher_lines, voucher_versions, financial_years, number_series, accounting_settings FROM books_app;
--> statement-breakpoint
REVOKE UPDATE ON voucher_versions FROM books_app;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON posted_voucher_lines FROM books_app;
--> statement-breakpoint
GRANT SELECT ON posted_voucher_lines TO books_app;
--> statement-breakpoint

-- ------------------------------------------------------------------------ RLS
-- The 0006 pattern: enabled, forced, explicit WITH CHECK.

ALTER TABLE accounting_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE accounting_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY accounting_settings_tenant_isolation ON accounting_settings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE financial_years ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE financial_years FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY financial_years_tenant_isolation ON financial_years
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE number_series ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE number_series FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY number_series_tenant_isolation ON number_series
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE vouchers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE vouchers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY vouchers_tenant_isolation ON vouchers
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE voucher_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE voucher_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY voucher_lines_tenant_isolation ON voucher_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE voucher_versions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE voucher_versions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY voucher_versions_tenant_isolation ON voucher_versions
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

SELECT set_config('app.scope_type', '', true);
