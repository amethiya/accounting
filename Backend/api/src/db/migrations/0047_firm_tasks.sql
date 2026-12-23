-- 0047_firm_tasks (T-2601, T-2602; M19): an accounting firm's own work.
--
--   * firm_task_rules / firm_task_rule_clients: repeating work ("GSTR-1 for every client, due the 11th"), as data.
--   * firm_tasks: one row per piece of work. `company_id` null = the firm's own work, not for a client.
--     UNIQUE (rule_id, company_id, period_start) makes creation from a rule safe to repeat: the daily job, a save and two
--     servers at once can never create the same month's task twice. Deleting is soft, so a deleted task is not recreated.
--   * The composite FKs to ca_firm_clients mean a task can only name a company the firm has (or had) an engagement with.
--   * Forced RLS: the firm's own session or the platform. No company branch: clients never see the firm's work list.
--
-- NUMBERING: 0042-0046 are reserved for parallel branches. Reversible: see 0047_firm_tasks.down.sql.

CREATE TABLE firm_task_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 150),
  notes text CHECK (notes IS NULL OR char_length(notes) BETWEEN 1 AND 2000),
  priority text NOT NULL CHECK (priority IN ('low','normal','high')),
  frequency text NOT NULL CHECK (frequency IN ('monthly','quarterly','yearly')),
  due_day smallint NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  due_month_offset smallint NOT NULL CHECK (due_month_offset BETWEEN 0 AND 12),
  lead_days smallint NOT NULL CHECK (lead_days BETWEEN 1 AND 60),
  applies_to text NOT NULL CHECK (applies_to IN ('all','gst','selected')),
  assign_to text NOT NULL CHECK (assign_to IN ('none','client_staff','person')),
  assignee_id uuid REFERENCES users(id),
  CHECK ((assign_to = 'person') = (assignee_id IS NOT NULL)),
  active boolean NOT NULL DEFAULT true,
  -- Due dates before this day are never created: work that was due before the rule existed (or while it was paused) is not invented.
  covered_from date NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, ca_firm_id)
);
--> statement-breakpoint
CREATE INDEX firm_task_rules_firm_idx ON firm_task_rules (ca_firm_id) WHERE deleted_at IS NULL;
--> statement-breakpoint

CREATE TABLE firm_task_rule_clients (
  rule_id uuid NOT NULL,
  ca_firm_id uuid NOT NULL,
  company_id uuid NOT NULL,
  PRIMARY KEY (rule_id, company_id),
  FOREIGN KEY (rule_id, ca_firm_id) REFERENCES firm_task_rules (id, ca_firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (ca_firm_id, company_id) REFERENCES ca_firm_clients (ca_firm_id, company_id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE TABLE firm_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE RESTRICT,
  seq integer NOT NULL,
  company_id uuid,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 150),
  notes text CHECK (notes IS NULL OR char_length(notes) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','done')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  due_on date,
  assignee_id uuid REFERENCES users(id),
  rule_id uuid,
  period_frequency text CHECK (period_frequency IN ('monthly','quarterly','yearly')),
  period_start date,
  CHECK ((rule_id IS NULL) = (period_start IS NULL) AND (rule_id IS NULL) = (period_frequency IS NULL)),
  CHECK (rule_id IS NULL OR (company_id IS NOT NULL AND due_on IS NOT NULL)),
  completed_at timestamptz,
  completed_by uuid REFERENCES users(id),
  CHECK ((status = 'done') = (completed_at IS NOT NULL)),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id),
  UNIQUE (ca_firm_id, seq),
  UNIQUE (rule_id, company_id, period_start),
  FOREIGN KEY (ca_firm_id, company_id) REFERENCES ca_firm_clients (ca_firm_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (rule_id, ca_firm_id) REFERENCES firm_task_rules (id, ca_firm_id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX firm_tasks_open_idx ON firm_tasks (ca_firm_id, due_on) INCLUDE (company_id, assignee_id) WHERE deleted_at IS NULL AND status <> 'done';
--> statement-breakpoint
CREATE INDEX firm_tasks_client_idx ON firm_tasks (ca_firm_id, company_id) WHERE deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX firm_tasks_done_idx ON firm_tasks (ca_firm_id, completed_at DESC) WHERE deleted_at IS NULL AND status = 'done';
--> statement-breakpoint

REVOKE DELETE ON firm_tasks FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON firm_task_rules FROM books_app;
--> statement-breakpoint

ALTER TABLE firm_task_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_task_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_task_rules_firm_only ON firm_task_rules
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint
ALTER TABLE firm_task_rule_clients ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_task_rule_clients FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_task_rule_clients_firm_only ON firm_task_rule_clients
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint
ALTER TABLE firm_tasks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_tasks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_tasks_firm_only ON firm_tasks
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
