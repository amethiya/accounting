-- T-0607 WP-3 — `ca_firm_clients.partner_id` can no longer be NULL.
--
-- 0009 added the column nullable (backfilled from `ca_firms.partner_id`) and a
-- composite FK `(ca_firm_id, partner_id) -> ca_firms (id, partner_id)`. A
-- composite FK defaults to MATCH SIMPLE, which skips the check when any column
-- is NULL, so a NULL `partner_id` would have bypassed the firm/partner
-- consistency guarantee and the partner RLS branch. NOT NULL closes it.
-- Fails (by design) if any existing row still has a NULL partner_id, i.e. an
-- engagement on a firm that has no partner; none can be created by the app.
ALTER TABLE ca_firm_clients ALTER COLUMN partner_id SET NOT NULL;
