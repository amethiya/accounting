-- 0084_dashboard_layouts (T-2732, M10 Dashboard)
--
-- dashboard_layouts: which cards a person sees on each dashboard and in which order. One row per person and dashboard, the
-- same for every client. No row = the standard dashboard in packages/shared/src/dashboard/layout.ts. Holds no figures.
--
-- Reversible: see 0084_dashboard_layouts.down.sql.
CREATE TABLE dashboard_layouts (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dashboard  text NOT NULL CHECK (dashboard IN ('business', 'practice')),
  widgets    jsonb NOT NULL CHECK (jsonb_typeof(widgets) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dashboard)
);
--> statement-breakpoint
ALTER TABLE dashboard_layouts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE dashboard_layouts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY dashboard_layouts_owner ON dashboard_layouts
  USING (user_id = app_current_user_id())
  WITH CHECK (user_id = app_current_user_id());
