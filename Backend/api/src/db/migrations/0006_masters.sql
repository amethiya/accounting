-- T-0301 — Masters: ledger_groups, ledgers, parties, items, bank_accounts,
-- tax_rates, hsn_codes, expense_categories.
--
-- Eight tables in one migration, deliberately never split: their foreign
-- keys reference each other (ledger_groups -> ledgers -> parties/
-- bank_accounts/expense_categories, and tax_rates -> items/hsn_codes), so
-- creating them separately would leave an intermediate migration with a
-- dangling reference.
--
-- Every table carries the same five bookkeeping columns, the same forced
-- RLS shape as migration 0001's `company_memberships` policy (explicit
-- WITH CHECK, never left to fall back to USING — T-0209 finding 3), and
-- `ON DELETE RESTRICT` on `company_id` (audit_log's 2026-08-23 lesson: a
-- tenant table that cascades makes "delete the company" quietly destroy
-- books).
--
-- Money is NUMERIC(18,2); rates and quantities are NUMERIC(18,4); never
-- float (HANDOFF §9.7). `items.sale_rate`/`purchase_rate` are NUMERIC(18,4)
-- — per-unit rates, not amounts, see the ticket's data-changes section for
-- why that's deliberate and not a mistake.
--
-- No DB-level format CHECK constraints for GSTIN/PAN/IFSC/HSN — validation
-- is format-only and lives in the Zod schema layer (masters.parties.schema.ts
-- etc.), consistent with "no checksum, no invented rule" (HANDOFF §9.9).
--
-- Every policy below reads `app_is_platform_scope() OR company_id =
-- app_current_company()` — deliberately, so a genuine platform-scope session
-- (no active company) can still be granted cross-tenant reads elsewhere. The
-- real hole that opens for THIS module specifically is a platform-scoped
-- caller hitting a masters route with no `X-Company-Id`: RLS alone would let
-- that request through and (if `app_current_company()` were still queried
-- against, which it never gets the chance to be here) return rows across
-- every company. Three layers close it in practice, not one: (1) the
-- `COMPANY_REQUIRED` guard in `masters.controller.ts`'s
-- `requireCompanyScope`, run as the first line of every one of the 40
-- routes, which throws 403 before any query runs — the layer proven
-- load-bearing by mutation testing (see
-- masters-t0301-company-required.test.ts); (2) even hypothetically without
-- that guard, every masters repository filters with an unconditional
-- `company_id = $N`, so a null company id simply matches no rows (a GET
-- returns empty, a write hits a NOT NULL violation) rather than leaking
-- another tenant's data; (3) RLS itself, for any caller that IS company-
-- scoped. None of the three is redundant to drop — this migration owns only
-- layer (3).



-- ------------------------------------------------------------------- enums

CREATE TYPE "public"."master_status" AS ENUM('active', 'inactive');
CREATE TYPE "public"."ledger_nature" AS ENUM('asset', 'liability', 'income', 'expense');
CREATE TYPE "public"."dr_cr" AS ENUM('dr', 'cr');
CREATE TYPE "public"."party_type" AS ENUM('customer', 'supplier', 'both');
CREATE TYPE "public"."item_type" AS ENUM('goods', 'service');
CREATE TYPE "public"."hsn_kind" AS ENUM('hsn', 'sac');

-- ------------------------------------------------------------ ledger_groups

CREATE TABLE "ledger_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "parent_id" uuid REFERENCES "ledger_groups"("id") ON DELETE RESTRICT,
  "nature" ledger_nature NOT NULL
);

CREATE UNIQUE INDEX "ledger_groups_company_name_key" ON "ledger_groups" ("company_id", lower("name"));
CREATE INDEX "ledger_groups_company_parent_idx" ON "ledger_groups" ("company_id", "parent_id");

ALTER TABLE "ledger_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ledger_groups" FORCE ROW LEVEL SECURITY;
CREATE POLICY "ledger_groups_tenant_isolation" ON "ledger_groups"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ------------------------------------------------------------------ ledgers

CREATE TABLE "ledgers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "code" text,
  "group_id" uuid NOT NULL REFERENCES "ledger_groups"("id") ON DELETE RESTRICT,
  "opening_balance" numeric(18,2) NOT NULL DEFAULT 0,
  "opening_dr_cr" dr_cr NOT NULL DEFAULT 'dr'
);

CREATE UNIQUE INDEX "ledgers_company_name_key" ON "ledgers" ("company_id", lower("name"));
CREATE UNIQUE INDEX "ledgers_company_code_key" ON "ledgers" ("company_id", lower("code")) WHERE "code" IS NOT NULL;
CREATE INDEX "ledgers_company_group_idx" ON "ledgers" ("company_id", "group_id");

ALTER TABLE "ledgers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ledgers" FORCE ROW LEVEL SECURITY;
CREATE POLICY "ledgers_tenant_isolation" ON "ledgers"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- --------------------------------------------------------------- tax_rates
--
-- Created before parties/items/hsn_codes/bank_accounts/expense_categories
-- purely for FK ordering (items and hsn_codes reference it); it has no
-- dependency of its own beyond companies.

CREATE TABLE "tax_rates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "rate" numeric(18,4) NOT NULL,
  "cess_rate" numeric(18,4) NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX "tax_rates_company_name_key" ON "tax_rates" ("company_id", lower("name"));
CREATE INDEX "tax_rates_company_rate_idx" ON "tax_rates" ("company_id", "rate");

ALTER TABLE "tax_rates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_rates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_rates_tenant_isolation" ON "tax_rates"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ------------------------------------------------------------------ parties

CREATE TABLE "parties" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "party_type" party_type NOT NULL DEFAULT 'customer',
  "legal_name" text,
  "gstin" text,
  "pan" text,
  "state_code" text NOT NULL,
  "phone" text,
  "email" text,
  "address_line1" text,
  "address_line2" text,
  "city" text,
  "pincode" text,
  -- No opening_balance/opening_dr_cr here — the party's control ledger
  -- (ledger_id, below) is the single source of truth for that fact
  -- (2026-08-27 architect decision, T-0301 addendum). Do not re-add these
  -- columns; a party's opening balance is read via ledger_id -> ledgers.
  "credit_days" integer,
  "ledger_id" uuid REFERENCES "ledgers"("id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "parties_company_name_key" ON "parties" ("company_id", lower("name"));
CREATE UNIQUE INDEX "parties_ledger_id_key" ON "parties" ("ledger_id") WHERE "ledger_id" IS NOT NULL;
CREATE INDEX "parties_company_type_idx" ON "parties" ("company_id", "party_type");
CREATE INDEX "parties_company_gstin_idx" ON "parties" ("company_id", "gstin") WHERE "gstin" IS NOT NULL;

ALTER TABLE "parties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "parties" FORCE ROW LEVEL SECURITY;
CREATE POLICY "parties_tenant_isolation" ON "parties"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- --------------------------------------------------------------------- items

CREATE TABLE "items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "code" text,
  "item_type" item_type NOT NULL DEFAULT 'goods',
  "unit" text NOT NULL,
  "hsn_code" text,
  "tax_rate_id" uuid REFERENCES "tax_rates"("id") ON DELETE RESTRICT,
  "sale_rate" numeric(18,4) NOT NULL DEFAULT 0,
  "purchase_rate" numeric(18,4) NOT NULL DEFAULT 0,
  "opening_stock" numeric(18,4) NOT NULL DEFAULT 0,
  "opening_stock_rate" numeric(18,4) NOT NULL DEFAULT 0,
  "reorder_level" numeric(18,4) NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX "items_company_name_key" ON "items" ("company_id", lower("name"));
CREATE UNIQUE INDEX "items_company_code_key" ON "items" ("company_id", lower("code")) WHERE "code" IS NOT NULL;
CREATE INDEX "items_company_hsn_idx" ON "items" ("company_id", "hsn_code") WHERE "hsn_code" IS NOT NULL;
CREATE INDEX "items_company_type_idx" ON "items" ("company_id", "item_type");

ALTER TABLE "items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "items_tenant_isolation" ON "items"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ------------------------------------------------------------ bank_accounts

CREATE TABLE "bank_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "bank_name" text,
  "account_number" text NOT NULL,
  "ifsc" text NOT NULL,
  "branch" text,
  "ledger_id" uuid REFERENCES "ledgers"("id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "bank_accounts_company_acct_ifsc_key" ON "bank_accounts" ("company_id", "account_number", "ifsc");
CREATE UNIQUE INDEX "bank_accounts_ledger_id_key" ON "bank_accounts" ("ledger_id") WHERE "ledger_id" IS NOT NULL;

ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_accounts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "bank_accounts_tenant_isolation" ON "bank_accounts"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- --------------------------------------------------------------- hsn_codes

CREATE TABLE "hsn_codes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "code" text NOT NULL,
  "kind" hsn_kind NOT NULL DEFAULT 'hsn',
  "description" text NOT NULL,
  "default_tax_rate_id" uuid REFERENCES "tax_rates"("id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "hsn_codes_company_code_key" ON "hsn_codes" ("company_id", "code");
CREATE INDEX "hsn_codes_company_kind_idx" ON "hsn_codes" ("company_id", "kind");

ALTER TABLE "hsn_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hsn_codes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "hsn_codes_tenant_isolation" ON "hsn_codes"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- -------------------------------------------------------- expense_categories
--
-- Flat — no `parent_id`. Do not add a Phase 4 foreign key here (e.g. from a
-- future `statement_txns.category_id`) without re-reading open question #38
-- first — whether Phase 4 points at this table, at `ledgers`, or at a new
-- bidirectional category table is Phase 4's decision, not this migration's.

CREATE TABLE "expense_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "status" master_status NOT NULL DEFAULT 'active',
  "is_system" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "ledger_id" uuid REFERENCES "ledgers"("id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "expense_categories_company_name_key" ON "expense_categories" ("company_id", lower("name"));

ALTER TABLE "expense_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_categories" FORCE ROW LEVEL SECURITY;
CREATE POLICY "expense_categories_tenant_isolation" ON "expense_categories"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
