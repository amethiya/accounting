-- M25 - group reports. A company group is one person's own list of companies to read together; it gives no access by
-- itself (every report checks that person's rights in each company again). Adjustments take out business done between
-- the companies in the combined figures only: they are never posted in any company's books.
--
-- Reversible: see 0055_company_groups.down.sql.

CREATE TABLE company_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX company_groups_owner_name_key ON company_groups (owner_user_id, lower(name));
--> statement-breakpoint

CREATE TABLE company_group_members (
  group_id uuid NOT NULL REFERENCES company_groups(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  position smallint NOT NULL,
  PRIMARY KEY (group_id, company_id)
);
--> statement-breakpoint

CREATE TABLE company_group_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES company_groups(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX company_group_adjustments_group_idx ON company_group_adjustments (group_id, entry_date);
--> statement-breakpoint

CREATE TABLE company_group_adjustment_lines (
  adjustment_id uuid NOT NULL REFERENCES company_group_adjustments(id) ON DELETE CASCADE,
  line_no smallint NOT NULL,
  account_key text NOT NULL,
  debit numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  PRIMARY KEY (adjustment_id, line_no),
  CHECK ((debit > 0) <> (credit > 0))
);
--> statement-breakpoint

ALTER TABLE company_groups ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_groups FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_groups_own ON company_groups
  USING (owner_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (owner_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE company_group_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_group_members FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_group_members_own ON company_group_members
  USING (EXISTS (SELECT 1 FROM company_groups g WHERE g.id = group_id))
  WITH CHECK (EXISTS (SELECT 1 FROM company_groups g WHERE g.id = group_id));
--> statement-breakpoint
ALTER TABLE company_group_adjustments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_group_adjustments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_group_adjustments_own ON company_group_adjustments
  USING (EXISTS (SELECT 1 FROM company_groups g WHERE g.id = group_id))
  WITH CHECK (EXISTS (SELECT 1 FROM company_groups g WHERE g.id = group_id));
--> statement-breakpoint
ALTER TABLE company_group_adjustment_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_group_adjustment_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_group_adjustment_lines_own ON company_group_adjustment_lines
  USING (EXISTS (SELECT 1 FROM company_group_adjustments a WHERE a.id = adjustment_id))
  WITH CHECK (EXISTS (SELECT 1 FROM company_group_adjustments a WHERE a.id = adjustment_id));
