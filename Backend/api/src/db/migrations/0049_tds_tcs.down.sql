-- Reverse of 0049_tds_tcs.sql (tooling only, never run in production). The vouchers that entries point at stay.
DROP TABLE IF EXISTS tds_deposit_entries, tds_deposits, tds_exclusions, tds_entries, tds_party_profiles, tds_settings, tds_sections;
