-- T-4701 D1/D9: own-scope audit reads for partners and CA firms (Q-AUD-01 A), plus entity and request indexes.
-- A partner reads only rows recorded in its own partner scope; a CA firm only rows recorded in its own firm scope.
-- Company rows stay readable by acting inside that company (audit_log_read, unchanged). Insert-only is untouched.
CREATE POLICY audit_log_read_own_scope ON audit_log FOR SELECT
  USING (
    (app_is_partner_scope() AND scope_type = 'partner' AND scope_id = app_current_partner())
    OR (scope_type = 'ca_firm' AND scope_id = app_current_ca_firm())
  );

CREATE INDEX IF NOT EXISTS audit_log_entity_idx ON audit_log (entity_type, entity_id, occurred_at);
CREATE INDEX IF NOT EXISTS audit_log_request_idx ON audit_log (request_id) WHERE request_id IS NOT NULL;
