-- Signature on printed documents (T-6510): a picture of a signature, and a digital signing certificate. The certificate file
-- and its password are kept encrypted by the server and are never sent out again.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE company_signatures (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  image_key text,
  image_type text,
  image_at timestamptz,
  certificate text,
  certificate_password text,
  certificate_name text,
  certificate_issuer text,
  valid_from timestamptz,
  valid_to timestamptz,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((image_key IS NULL) = (image_type IS NULL)),
  CHECK ((certificate IS NULL) = (certificate_password IS NULL) AND (certificate IS NULL) = (certificate_name IS NULL))
);
--> statement-breakpoint
ALTER TABLE company_signatures ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_signatures FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_signatures_tenant ON company_signatures USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON company_signatures TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON company_signatures FROM books_app;
