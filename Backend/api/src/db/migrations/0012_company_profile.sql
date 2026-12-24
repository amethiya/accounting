-- T-0704 — Company profile (PRD §4.1 company form, entity type, logo).
--
-- NUMBERING: the ticket calls this 0012 too, but 0011 is accounting (T-0801),
-- so this is the next free index after it: 0012.
--
-- Every new column is nullable (D1): existing companies and firm-created
-- clients have only a name, and "required" is enforced by the profile PUT,
-- reported by GET as completeness.missing. Currency is INR only in v1 (D4).
-- No RLS change: the companies policy from T-0601 applies to new columns.

CREATE TYPE company_entity_type AS ENUM ('proprietorship', 'partnership', 'llp', 'private_limited', 'public_limited');
--> statement-breakpoint

ALTER TABLE companies
  ADD COLUMN address_line1 text,
  ADD COLUMN address_line2 text,
  ADD COLUMN city text,
  ADD COLUMN pincode text CHECK (pincode IS NULL OR pincode ~ '^[1-9][0-9]{5}$'),
  ADD COLUMN phone text,
  ADD COLUMN email text,
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  ADD COLUMN entity_type company_entity_type,
  ADD COLUMN logo_file_key text,
  ADD COLUMN logo_content_type text,
  ADD COLUMN logo_sha256 char(64),
  ADD COLUMN logo_updated_at timestamptz;
