-- 0024_brands (T-1307, M5, build step 13): the minimal `brands` table (Q-UI-03 A, resolves #46).
--
--   * brands: one platform default and one row per partner (brand tokens as jsonb, validated by the seed)
--   * forced RLS: everyone reads (brand tokens are not tenant secrets), only platform scope writes
--   * REVOKE DELETE; no API and no edit screen (M27 adds them)
--
-- Data comes only from the seed (seed-brands.ts). Reversible: see 0024_brands.down.sql.

CREATE TABLE brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid UNIQUE REFERENCES partners(id) ON DELETE RESTRICT,
  is_platform_default boolean NOT NULL DEFAULT false,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  brand jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (is_platform_default = (partner_id IS NULL))
);
--> statement-breakpoint

CREATE UNIQUE INDEX brands_platform_default_key ON brands (is_platform_default) WHERE is_platform_default;
--> statement-breakpoint

ALTER TABLE brands ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE brands FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY brands_read ON brands FOR SELECT USING (true);
--> statement-breakpoint
CREATE POLICY brands_insert ON brands FOR INSERT WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY brands_update ON brands FOR UPDATE USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint

REVOKE DELETE ON brands FROM books_app;
