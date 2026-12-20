-- 0032_client_requests (T-1801): client requests foundation (M42, build step 18).
--
-- Voucher queries, document requests and client questions between a company and its accounting firm.
--
--   * client_requests: one row per request. status (open / resolved / cancelled) and waiting_on (whose turn it is)
--     are separate. Text + CHECK instead of pg enums so a kind or status can be added without an enum migration.
--   * client_request_messages: the thread (messages and status events), append-only (guard trigger SQLSTATE BKR03,
--     grants revoked), practice-only internal notes via visibility.
--   * Forced RLS on both. client_requests SELECT has a READ-ONLY ca_firm branch (same shape as review_items_select:
--     the firm sees requests of clients it is still actively engaged with); messages are company-only.
--   * Reversible: see 0032_client_requests.down.sql.
--> statement-breakpoint

CREATE TABLE client_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  seq integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('query','document','question')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','cancelled')),
  waiting_on text NOT NULL CHECK (waiting_on IN ('client','practice')),
  raised_side text NOT NULL CHECK (raised_side IN ('client','practice')),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 150),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high')),
  due_on date,
  period_label text CHECK (period_label IS NULL OR char_length(period_label) <= 60),
  link_type text,
  link_id uuid,
  linked_summary jsonb,
  CHECK ((link_type IS NULL) = (link_id IS NULL)),
  CHECK (kind <> 'document' OR link_type IS NULL),
  CHECK (kind = 'document' OR period_label IS NULL),
  CHECK ((kind = 'question') = (raised_side = 'client')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_shared_message_at timestamptz NOT NULL DEFAULT now(),
  shared_message_count integer NOT NULL DEFAULT 0,
  file_count integer NOT NULL DEFAULT 0,
  last_actor_side text NOT NULL CHECK (last_actor_side IN ('client','practice')),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users(id),
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES users(id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, seq),
  UNIQUE (company_id, id)
);
--> statement-breakpoint

CREATE INDEX client_requests_open_idx ON client_requests (company_id, status, waiting_on, last_shared_message_at DESC);
--> statement-breakpoint
CREATE INDEX client_requests_firm_idx ON client_requests (ca_firm_id, status, waiting_on) WHERE status = 'open';
--> statement-breakpoint
CREATE INDEX client_requests_link_idx ON client_requests (company_id, link_type, link_id) WHERE link_id IS NOT NULL;
--> statement-breakpoint

CREATE TABLE client_request_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  request_id uuid NOT NULL,
  FOREIGN KEY (company_id, request_id) REFERENCES client_requests (company_id, id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('message','event')),
  event text CHECK (event IN ('raised','resolved','cancelled','reopened')),
  CHECK ((kind = 'event') = (event IS NOT NULL)),
  visibility text NOT NULL DEFAULT 'shared' CHECK (visibility IN ('shared','internal')),
  body text CHECK (body IS NULL OR char_length(body) BETWEEN 1 AND 4000),
  CHECK (kind = 'event' OR body IS NOT NULL),
  author_id uuid NOT NULL REFERENCES users(id),
  author_side text NOT NULL CHECK (author_side IN ('client','practice')),
  author_via_type scope_type NOT NULL,
  author_via_id uuid,
  CHECK (visibility = 'shared' OR author_side = 'practice'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint

CREATE INDEX client_request_messages_thread_idx ON client_request_messages (company_id, request_id, created_at);
--> statement-breakpoint
CREATE INDEX client_request_messages_recent_idx ON client_request_messages (company_id, created_at DESC) WHERE visibility = 'shared';
--> statement-breakpoint

-- Same pattern as review_history_is_append_only (0019): the thread is insert-only, even for the table owner.
CREATE FUNCTION client_request_messages_is_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'BKR03';
END $$;
--> statement-breakpoint
CREATE TRIGGER client_request_messages_append_only BEFORE UPDATE OR DELETE ON client_request_messages
  FOR EACH ROW EXECUTE FUNCTION client_request_messages_is_append_only();
--> statement-breakpoint

REVOKE UPDATE, DELETE ON client_request_messages FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON client_requests FROM books_app;
--> statement-breakpoint

ALTER TABLE client_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE client_requests FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY client_requests_select ON client_requests FOR SELECT
  USING (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR (
      app_current_ca_firm() IS NOT NULL
      AND ca_firm_id = app_current_ca_firm()
      AND EXISTS (
        SELECT 1 FROM ca_firm_clients e
         WHERE e.ca_firm_id = client_requests.ca_firm_id
           AND e.company_id = client_requests.company_id
           AND e.status = 'active'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY client_requests_insert ON client_requests FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY client_requests_update ON client_requests FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE client_request_messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE client_request_messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY client_request_messages_select ON client_request_messages FOR SELECT
  USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY client_request_messages_insert ON client_request_messages FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
