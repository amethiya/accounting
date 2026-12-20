-- T-2704 D5: speed up the platform analytics series over the (insert-only) audit log.
CREATE INDEX IF NOT EXISTS audit_log_occurred_idx ON audit_log (occurred_at);
CREATE INDEX IF NOT EXISTS audit_log_action_occurred_idx ON audit_log (action, occurred_at);
