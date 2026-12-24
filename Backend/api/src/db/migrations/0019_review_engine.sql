-- 0019_review_engine (T-1001, M40): the review pipeline's state, timeline and comments.
--
--   * enums review_state / review_route / review_event_kind / review_comment_visibility / review_comment_kind
--   * review_items: the state table AND the queue read model (one row per reviewable document, maintained
--     only by the review engine, in the same transaction as each transition)
--   * review_comments, review_events: append-only (grants revoked, plus a guard trigger so even the owner
--     cannot edit history by accident)
--   * guard trigger review_items_guard (SQLSTATE BKR01): identity never changes, final rows are immutable,
--     only the documented state moves are allowed, version never decreases
--   * forced RLS on all three; review_items also has a READ-ONLY ca_firm branch (the firm sees the items
--     routed to it on clients it is still engaged with); no partner branch
--   * queue indexes (company side and the firm queue T-1101 will read)
--
-- NUMBERING: this is 0019 (0017 settings and 0018 number series exist).
-- Reversible: see 0019_review_engine.down.sql.

CREATE TYPE review_state AS ENUM ('draft','submitted','returned','approved','posted','discarded','voided');
--> statement-breakpoint
CREATE TYPE review_route AS ENUM ('practice','company');
--> statement-breakpoint
CREATE TYPE review_event_kind AS ENUM ('submitted','withdrawn','review_started','author_edited','reviewer_edited','returned','approved','discarded','voided');
--> statement-breakpoint
CREATE TYPE review_comment_visibility AS ENUM ('shared','internal');
--> statement-breakpoint
CREATE TYPE review_comment_kind AS ENUM ('comment','rejection');
--> statement-breakpoint

CREATE TABLE review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_type text NOT NULL CHECK (document_type ~ '^[a-z][a-z_]{1,40}$'),
  document_id uuid NOT NULL,
  module text NOT NULL,
  state review_state NOT NULL,
  version integer NOT NULL DEFAULT 1,
  policy review_policy NOT NULL CHECK (policy <> 'auto'),
  policy_source text NOT NULL CHECK (policy_source IN ('override','company','auto')),
  route review_route NOT NULL,
  ca_firm_id uuid REFERENCES ca_firms(id),
  route_fallback boolean NOT NULL DEFAULT false,
  submission_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL REFERENCES users(id),
  submitted_by uuid REFERENCES users(id),
  submitted_at timestamptz,
  review_started_at timestamptz,
  review_started_by uuid REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  state_changed_at timestamptz NOT NULL DEFAULT now(),
  description text CHECK (char_length(description) <= 200),
  counterparty_name text CHECK (char_length(counterparty_name) <= 200),
  document_date date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  document_number text CHECK (char_length(document_number) <= 40),
  voucher_id uuid,
  voucher_number text,
  warning_codes text[] NOT NULL DEFAULT '{}',
  comment_count integer NOT NULL DEFAULT 0,
  internal_comment_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, document_type, document_id),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  CHECK ((route = 'practice') = (ca_firm_id IS NOT NULL)),
  CHECK (NOT route_fallback OR route = 'company'),
  CHECK (state <> 'posted' OR voucher_id IS NOT NULL),
  CHECK (submitted_at IS NOT NULL AND submitted_by IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX review_items_company_state_idx ON review_items (company_id, state, submitted_at, id);
--> statement-breakpoint
CREATE INDEX review_items_company_submitter_idx ON review_items (company_id, submitted_by, state_changed_at DESC, id);
--> statement-breakpoint
CREATE INDEX review_items_firm_submitted_idx ON review_items (ca_firm_id, submitted_at, id) WHERE state = 'submitted' AND ca_firm_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX review_items_firm_docdate_idx ON review_items (ca_firm_id, document_date, id) WHERE state = 'submitted' AND ca_firm_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX review_items_firm_amount_idx ON review_items (ca_firm_id, amount, id) WHERE state = 'submitted' AND ca_firm_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX review_items_firm_state_idx ON review_items (ca_firm_id, state, state_changed_at DESC, id) WHERE ca_firm_id IS NOT NULL;
--> statement-breakpoint

CREATE TABLE review_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  review_item_id uuid NOT NULL,
  parent_id uuid,
  kind review_comment_kind NOT NULL DEFAULT 'comment',
  visibility review_comment_visibility NOT NULL DEFAULT 'shared',
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  author_id uuid NOT NULL REFERENCES users(id),
  author_via_type scope_type NOT NULL,
  author_via_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, review_item_id) REFERENCES review_items (company_id, id),
  FOREIGN KEY (company_id, parent_id) REFERENCES review_comments (company_id, id),
  CHECK (kind <> 'rejection' OR visibility = 'shared')
);
--> statement-breakpoint
CREATE INDEX review_comments_item_idx ON review_comments (review_item_id, created_at, id);
--> statement-breakpoint

CREATE TABLE review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  review_item_id uuid NOT NULL,
  seq integer NOT NULL,
  kind review_event_kind NOT NULL,
  from_state review_state,
  to_state review_state NOT NULL,
  item_version integer NOT NULL,
  actor_id uuid NOT NULL REFERENCES users(id),
  actor_via_type scope_type NOT NULL,
  actor_via_id uuid,
  comment_id uuid,
  snapshot jsonb,
  before_snapshot jsonb,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (review_item_id, seq),
  FOREIGN KEY (company_id, review_item_id) REFERENCES review_items (company_id, id),
  FOREIGN KEY (company_id, comment_id) REFERENCES review_comments (company_id, id),
  CHECK ((kind = 'reviewer_edited') = (before_snapshot IS NOT NULL)),
  CHECK (kind NOT IN ('submitted','approved','reviewer_edited') OR snapshot IS NOT NULL)
);
--> statement-breakpoint

-- ----------------------------------------------------------------- guards

-- BKR01: the engine's state machine, backed in the database. It does not decide authority (the service does).
CREATE FUNCTION review_items_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.document_type IS DISTINCT FROM OLD.document_type
     OR NEW.document_id IS DISTINCT FROM OLD.document_id
     OR NEW.module IS DISTINCT FROM OLD.module
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'a review item''s identity never changes' USING ERRCODE = 'BKR01';
  END IF;
  IF OLD.state IN ('discarded','voided') THEN
    RAISE EXCEPTION 'a % review item is immutable', OLD.state USING ERRCODE = 'BKR01';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'a review item''s version never decreases' USING ERRCODE = 'BKR01';
  END IF;
  IF NEW.state IS DISTINCT FROM OLD.state THEN
    IF NOT (
      (OLD.state = 'draft'     AND NEW.state IN ('submitted','discarded','voided'))
      OR (OLD.state = 'submitted' AND NEW.state IN ('draft','returned','approved','posted'))
      OR (OLD.state = 'returned'  AND NEW.state IN ('submitted','discarded','voided'))
      OR (OLD.state = 'posted'    AND NEW.state = 'voided')
      OR (OLD.state = 'approved'  AND NEW.state = 'voided')
    ) THEN
      RAISE EXCEPTION 'review item state cannot go from % to %', OLD.state, NEW.state USING ERRCODE = 'BKR01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER review_items_guard BEFORE UPDATE ON review_items FOR EACH ROW EXECUTE FUNCTION review_items_guard();
--> statement-breakpoint

-- Same pattern as audit_log_is_append_only (0001): history is insert-only, even for the table owner.
CREATE FUNCTION review_history_is_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'BKR02';
END $$;
--> statement-breakpoint
CREATE TRIGGER review_events_append_only BEFORE UPDATE OR DELETE ON review_events FOR EACH ROW EXECUTE FUNCTION review_history_is_append_only();
--> statement-breakpoint
CREATE TRIGGER review_comments_append_only BEFORE UPDATE OR DELETE ON review_comments FOR EACH ROW EXECUTE FUNCTION review_history_is_append_only();
--> statement-breakpoint

-- ------------------------------------------------------------------ grants

REVOKE UPDATE, DELETE ON review_events, review_comments FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON review_items FROM books_app;
--> statement-breakpoint

-- -------------------------------------------------------------------- RLS
-- Enabled and forced. review_items SELECT has the read-only ca_firm branch (plan §4.6): a firm session reads,
-- never writes, the items routed to it on clients it is still engaged with. No partner branch (plan §3.2 C5).

ALTER TABLE review_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE review_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY review_items_select ON review_items FOR SELECT
  USING (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR (
      app_current_ca_firm() IS NOT NULL
      AND ca_firm_id = app_current_ca_firm()
      AND EXISTS (
        SELECT 1 FROM ca_firm_clients e
         WHERE e.ca_firm_id = review_items.ca_firm_id
           AND e.company_id = review_items.company_id
           AND e.status = 'active'
      )
    )
  );
--> statement-breakpoint
CREATE POLICY review_items_insert ON review_items FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY review_items_update ON review_items FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE review_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE review_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY review_events_select ON review_events FOR SELECT
  USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY review_events_insert ON review_events FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE review_comments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE review_comments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY review_comments_select ON review_comments FOR SELECT
  USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY review_comments_insert ON review_comments FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
