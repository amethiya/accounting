-- 0021_review_firm_settings (T-1101, M41): the per-firm SLA threshold of the practice review queue (Q-REV-12 A).
--
--   * review_firm_settings: one row per CA firm; a firm with no row uses 48 hours (applied by the service)
--   * sla_hours 1..720; optimistic `version` for the PUT
--   * forced RLS: the firm's own session (or platform) only; DELETE revoked (rows are never removed)
--
--   * three PARTIAL indexes for the other queue statements (EXPLAIN on a 75,000-item scale seed showed a sequential
--     scan for them; the T-1001 firm_state index cannot serve them because RLS applies its policy quals before any
--     non-leakproof user qual such as `state = 'returned'` (enum_eq), so `state` never becomes an index condition,
--     whereas a PARTIAL index predicate is proved at plan time and is not restricted that way):
--       - review_items_firm_returned_idx : the `returned` tab, ordered by state_changed_at
--       - review_items_firm_decided_idx  : the `decided` tab (posted or approved), ordered by state_changed_at
--       - review_items_firm_open_cover_idx : covering (index-only) for the summary's aggregate over open items
--
-- NUMBERING: 0020 is review_bulk_runs; this is 0021.
-- Reversible: see 0021_review_firm_settings.down.sql.

CREATE TABLE review_firm_settings (
  ca_firm_id uuid PRIMARY KEY REFERENCES ca_firms(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  sla_hours smallint NOT NULL DEFAULT 48 CHECK (sla_hours BETWEEN 1 AND 720),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);
--> statement-breakpoint
REVOKE DELETE ON review_firm_settings FROM books_app;
--> statement-breakpoint
ALTER TABLE review_firm_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE review_firm_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY review_firm_settings_tenant_isolation ON review_firm_settings
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint

CREATE INDEX review_items_firm_returned_idx ON review_items (ca_firm_id, state_changed_at DESC, id DESC)
  WHERE state = 'returned' AND ca_firm_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX review_items_firm_decided_idx ON review_items (ca_firm_id, state_changed_at DESC, id DESC)
  WHERE state IN ('posted','approved') AND ca_firm_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX review_items_firm_open_cover_idx ON review_items (ca_firm_id, company_id)
  INCLUDE (state, module, document_type, amount, submitted_at, warning_codes)
  WHERE state IN ('submitted','returned') AND ca_firm_id IS NOT NULL;
