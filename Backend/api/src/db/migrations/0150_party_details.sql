-- T-6501: more details on customers, suppliers and accounts. The short name (alias) is searched like the name.
ALTER TABLE parties
  ADD COLUMN alias text,
  ADD COLUMN uin text CHECK (uin ~ '^[0-9]{4}[A-Z]{3}[0-9]{5}[0-9A-Z]{3}$'),
  ADD COLUMN cin text CHECK (cin ~ '^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$'),
  ADD COLUMN udyam_number text CHECK (udyam_number ~ '^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$'),
  ADD COLUMN bank_name text,
  ADD COLUMN bank_account_number text CHECK (bank_account_number ~ '^[0-9]{9,18}$'),
  ADD COLUMN bank_ifsc text CHECK (bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$');
--> statement-breakpoint
ALTER TABLE ledgers ADD COLUMN alias text;
--> statement-breakpoint
-- Small suppliers already hold a Udyam number of their own (0110): bring it onto the supplier's card.
UPDATE parties p SET udyam_number = m.udyam_number
  FROM supplier_msme m WHERE m.company_id = p.company_id AND m.party_id = p.id AND m.udyam_number IS NOT NULL;
--> statement-breakpoint
-- The number is one fact shown in two places. Whichever screen changes it, the other follows.
CREATE FUNCTION party_udyam_to_msme() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE supplier_msme SET udyam_number = NEW.udyam_number, version = version + 1, updated_at = now()
   WHERE company_id = NEW.company_id AND party_id = NEW.id AND udyam_number IS DISTINCT FROM NEW.udyam_number
     AND (NEW.udyam_number IS NOT NULL OR size NOT IN ('micro', 'small'));
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER parties_udyam_to_msme AFTER UPDATE OF udyam_number ON parties
  FOR EACH ROW WHEN (OLD.udyam_number IS DISTINCT FROM NEW.udyam_number) EXECUTE FUNCTION party_udyam_to_msme();
--> statement-breakpoint
CREATE FUNCTION msme_udyam_to_party() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE parties SET udyam_number = NEW.udyam_number
   WHERE company_id = NEW.company_id AND id = NEW.party_id AND NEW.udyam_number IS NOT NULL AND udyam_number IS DISTINCT FROM NEW.udyam_number;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER supplier_msme_udyam_to_party AFTER INSERT OR UPDATE OF udyam_number ON supplier_msme
  FOR EACH ROW EXECUTE FUNCTION msme_udyam_to_party();
