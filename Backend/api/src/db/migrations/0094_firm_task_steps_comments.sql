-- 0094_firm_task_steps_comments (T-5804; M19): the smaller steps of a firm task, and what people say about it.
--
--   * firm_task_steps: a tick list under one task. Removing is soft, like the task itself.
--   * firm_task_comments: messages between the firm's own people. A removed comment keeps its row, so the audit log still
--     points at something, but its text is never sent out again.
--   * The composite FKs to firm_tasks keep a step or comment in the same firm as its task.
--   * Forced RLS: the firm's own session or the platform. Clients never see either.
--
-- Reversible: see 0094_firm_task_steps_comments.down.sql.

ALTER TABLE firm_tasks ADD CONSTRAINT firm_tasks_id_firm_key UNIQUE (id, ca_firm_id);
--> statement-breakpoint

CREATE TABLE firm_task_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL,
  ca_firm_id uuid NOT NULL,
  position integer NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  done_at timestamptz,
  done_by uuid REFERENCES users(id),
  CHECK ((done_at IS NULL) = (done_by IS NULL)),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  FOREIGN KEY (task_id, ca_firm_id) REFERENCES firm_tasks (id, ca_firm_id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX firm_task_steps_task_idx ON firm_task_steps (task_id, position) WHERE deleted_at IS NULL;
--> statement-breakpoint

CREATE TABLE firm_task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL,
  ca_firm_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  author_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id),
  FOREIGN KEY (task_id, ca_firm_id) REFERENCES firm_tasks (id, ca_firm_id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX firm_task_comments_task_idx ON firm_task_comments (task_id, created_at) WHERE deleted_at IS NULL;
--> statement-breakpoint

REVOKE DELETE ON firm_task_steps FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON firm_task_comments FROM books_app;
--> statement-breakpoint

ALTER TABLE firm_task_steps ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_task_steps FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_task_steps_firm_only ON firm_task_steps
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint
ALTER TABLE firm_task_comments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_task_comments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_task_comments_firm_only ON firm_task_comments
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
