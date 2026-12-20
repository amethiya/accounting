-- T-0402 — Statement Engine (Module 2): uploads, txns, the counterparty
-- register (statement_parties + aliases) and remembered column mappings.
--
-- Five tables and twelve enums in one migration (their foreign keys reference
-- each other). Every table carries company_id (ON DELETE RESTRICT), the same
-- forced-RLS block as 0006_masters.sql with an explicit WITH CHECK, and money
-- is NUMERIC(18,2) — never float (HANDOFF §9.7).
--
-- Nothing here is ever deleted by application code: an upload is retired with
-- status = 'discarded' (HANDOFF §9.10 spirit). The extracted txn columns
-- (txn_date, narration, reference, debit, credit, running_balance, confidence,
-- page, seq) are never updated by any Module 2 code path.

-- ------------------------------------------------------------------- enums

CREATE TYPE "public"."statement_upload_status" AS ENUM('queued', 'processing', 'needs_mapping', 'parsed', 'failed', 'discarded');
CREATE TYPE "public"."statement_file_type" AS ENUM('pdf', 'image', 'xlsx', 'xls', 'csv');
CREATE TYPE "public"."statement_mapping_source_kind" AS ENUM('spreadsheet', 'csv');
CREATE TYPE "public"."statement_mapping_origin" AS ENUM('auto', 'remembered', 'user');
CREATE TYPE "public"."statement_balance_check" AS ENUM('ok', 'mismatch', 'unavailable');
CREATE TYPE "public"."statement_side" AS ENUM('purchase', 'sales');
CREATE TYPE "public"."statement_value_source" AS ENUM('auto', 'user');
CREATE TYPE "public"."statement_link_source" AS ENUM('auto', 'user', 'created');
CREATE TYPE "public"."statement_txn_channel" AS ENUM('upi', 'neft', 'imps', 'rtgs', 'nach', 'cheque', 'cash', 'bank', 'transfer', 'other');
CREATE TYPE "public"."statement_party_status" AS ENUM('active', 'merged');
CREATE TYPE "public"."statement_party_origin" AS ENUM('detected', 'manual');
CREATE TYPE "public"."statement_alias_origin" AS ENUM('detected', 'manual', 'rename', 'merge');

-- --------------------------------------------------------- statement_uploads

CREATE TABLE "statement_uploads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "bank_account_id" uuid NOT NULL REFERENCES "bank_accounts"("id") ON DELETE RESTRICT,
  "file_key" text NOT NULL,
  "original_filename" text NOT NULL,
  "file_size_bytes" integer NOT NULL,
  "file_sha256" char(64) NOT NULL,
  "file_type" statement_file_type NOT NULL,
  "status" statement_upload_status NOT NULL DEFAULT 'queued',
  "failure_code" text,
  "failure_message" text,
  "attempts" integer NOT NULL DEFAULT 0,
  "retry_round" integer NOT NULL DEFAULT 0,
  "parser_used" text,
  "bank_detected" text,
  "account_number_detected" text,
  "page_count" integer,
  "period_from" date,
  "period_to" date,
  "opening_balance" numeric(18,2),
  "closing_balance" numeric(18,2),
  "warnings" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "balance_check" statement_balance_check,
  "row_count" integer NOT NULL DEFAULT 0,
  "balance_mismatch_count" integer NOT NULL DEFAULT 0,
  "low_confidence_count" integer NOT NULL DEFAULT 0,
  "duplicate_count" integer NOT NULL DEFAULT 0,
  "uploaded_by" uuid NOT NULL REFERENCES "users"("id"),
  "parsed_at" timestamptz,
  "discarded_at" timestamptz,
  "discarded_by" uuid REFERENCES "users"("id"),
  "mapping_request" jsonb,
  "column_mapping" jsonb,
  "column_mapping_origin" statement_mapping_origin
);

CREATE UNIQUE INDEX "statement_uploads_file_once" ON "statement_uploads" ("company_id", "bank_account_id", "file_sha256") WHERE "status" <> 'discarded';
CREATE INDEX "statement_uploads_company_created_idx" ON "statement_uploads" ("company_id", "created_at" DESC);
CREATE INDEX "statement_uploads_company_bank_idx" ON "statement_uploads" ("company_id", "bank_account_id");
CREATE INDEX "statement_uploads_company_status_idx" ON "statement_uploads" ("company_id", "status");

ALTER TABLE "statement_uploads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "statement_uploads" FORCE ROW LEVEL SECURITY;
CREATE POLICY "statement_uploads_tenant_isolation" ON "statement_uploads"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- -------------------------------------------------------- statement_parties

CREATE TABLE "statement_parties" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "name" text NOT NULL,
  "name_key" text NOT NULL,
  "party_id" uuid REFERENCES "parties"("id") ON DELETE RESTRICT,
  "link_source" statement_link_source,
  "origin" statement_party_origin NOT NULL,
  "status" statement_party_status NOT NULL DEFAULT 'active',
  "merged_into_id" uuid REFERENCES "statement_parties"("id") ON DELETE RESTRICT,
  CONSTRAINT "statement_parties_link_source_chk" CHECK (("party_id" IS NULL) = ("link_source" IS NULL)),
  CONSTRAINT "statement_parties_merged_chk" CHECK (("merged_into_id" IS NOT NULL) = ("status" = 'merged'))
);

CREATE UNIQUE INDEX "statement_parties_company_name_key" ON "statement_parties" ("company_id", "name_key") WHERE "status" = 'active';
CREATE UNIQUE INDEX "statement_parties_company_party_key" ON "statement_parties" ("company_id", "party_id") WHERE "party_id" IS NOT NULL AND "status" = 'active';
CREATE INDEX "statement_parties_company_status_idx" ON "statement_parties" ("company_id", "status");

ALTER TABLE "statement_parties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "statement_parties" FORCE ROW LEVEL SECURITY;
CREATE POLICY "statement_parties_tenant_isolation" ON "statement_parties"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ---------------------------------------------------- statement_party_aliases

CREATE TABLE "statement_party_aliases" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "statement_party_id" uuid NOT NULL REFERENCES "statement_parties"("id") ON DELETE RESTRICT,
  "alias_key" text NOT NULL,
  "sample_raw" text NOT NULL,
  "origin" statement_alias_origin NOT NULL
);

CREATE UNIQUE INDEX "statement_party_aliases_company_key" ON "statement_party_aliases" ("company_id", "alias_key");
CREATE INDEX "statement_party_aliases_company_party_idx" ON "statement_party_aliases" ("company_id", "statement_party_id");

ALTER TABLE "statement_party_aliases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "statement_party_aliases" FORCE ROW LEVEL SECURITY;
CREATE POLICY "statement_party_aliases_tenant_isolation" ON "statement_party_aliases"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ------------------------------------------------------------ statement_txns

CREATE TABLE "statement_txns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "upload_id" uuid NOT NULL REFERENCES "statement_uploads"("id") ON DELETE RESTRICT,
  "bank_account_id" uuid NOT NULL REFERENCES "bank_accounts"("id") ON DELETE RESTRICT,
  "seq" integer NOT NULL,
  "page" integer NOT NULL,
  "source_row" integer,
  "txn_date" date NOT NULL,
  "narration" text NOT NULL,
  "reference" text,
  "debit" numeric(18,2),
  "credit" numeric(18,2),
  "running_balance" numeric(18,2),
  "confidence" numeric(5,4) NOT NULL,
  "balance_mismatch" boolean NOT NULL DEFAULT false,
  "channel" statement_txn_channel NOT NULL,
  "detected_party_raw" text,
  "detected_party_vpa" text,
  "detected_party_id" uuid REFERENCES "statement_parties"("id") ON DELETE RESTRICT,
  "detection_score" numeric(5,4),
  "assigned_party_id" uuid REFERENCES "statement_parties"("id") ON DELETE RESTRICT,
  "assigned_by" uuid REFERENCES "users"("id"),
  "assigned_at" timestamptz,
  "side" statement_side NOT NULL,
  "side_source" statement_value_source NOT NULL DEFAULT 'auto',
  "duplicate_of_txn_id" uuid REFERENCES "statement_txns"("id") ON DELETE RESTRICT,
  "fingerprint" char(64),
  CONSTRAINT "statement_txns_confidence_chk" CHECK ("confidence" BETWEEN 0 AND 1),
  CONSTRAINT "statement_txns_one_side_chk" CHECK (("debit" IS NULL) <> ("credit" IS NULL)),
  CONSTRAINT "statement_txns_positive_chk" CHECK (COALESCE("debit", "credit") > 0),
  CONSTRAINT "statement_txns_assignment_chk" CHECK (
    ("assigned_party_id" IS NULL) = ("assigned_by" IS NULL)
    AND ("assigned_party_id" IS NULL) = ("assigned_at" IS NULL)
  ),
  CONSTRAINT "statement_txns_assigned_not_duplicate_chk" CHECK (NOT ("assigned_party_id" IS NOT NULL AND "duplicate_of_txn_id" IS NOT NULL))
);

CREATE UNIQUE INDEX "statement_txns_upload_seq_key" ON "statement_txns" ("upload_id", "seq");
CREATE INDEX "statement_txns_company_assigned_idx" ON "statement_txns" ("company_id", "assigned_party_id");
CREATE INDEX "statement_txns_company_detected_idx" ON "statement_txns" ("company_id", "detected_party_id") WHERE "assigned_party_id" IS NULL;
CREATE INDEX "statement_txns_company_date_idx" ON "statement_txns" ("company_id", "txn_date");
CREATE INDEX "statement_txns_company_bank_fingerprint_idx" ON "statement_txns" ("company_id", "bank_account_id", "fingerprint") WHERE "fingerprint" IS NOT NULL;
CREATE INDEX "statement_txns_upload_idx" ON "statement_txns" ("upload_id");

ALTER TABLE "statement_txns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "statement_txns" FORCE ROW LEVEL SECURITY;
CREATE POLICY "statement_txns_tenant_isolation" ON "statement_txns"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ----------------------------------------------------- statement_column_mappings

CREATE TABLE "statement_column_mappings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "bank_account_id" uuid NOT NULL REFERENCES "bank_accounts"("id") ON DELETE RESTRICT,
  "source_kind" statement_mapping_source_kind NOT NULL,
  "mapping" jsonb NOT NULL,
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "updated_by" uuid NOT NULL REFERENCES "users"("id"),
  "last_used_at" timestamptz
);

CREATE UNIQUE INDEX "statement_column_mappings_key" ON "statement_column_mappings" ("company_id", "bank_account_id", "source_kind");

ALTER TABLE "statement_column_mappings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "statement_column_mappings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "statement_column_mappings_tenant_isolation" ON "statement_column_mappings"
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
