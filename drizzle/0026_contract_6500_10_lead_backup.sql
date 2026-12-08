-- 2026-12-08 (Grok Bot): offer moves from $6,000 to $6,500 upfront for 10 qualified leads ($4,500 non refundable ad and setup fund + $2,000 fee at $200 per lead).
-- Backs up every contract draft first. No draft rows change: the fund and total are not stored per draft (the fund is a code constant,
-- DEFAULT_AD_AND_SETUP_FUND, now 4500), and leads per batch (10) and fee per lead (200) are the same in both versions.
-- The payment link default is unchanged: it is still the old $6,500 link for 5 consultations and must be replaced.
CREATE TABLE IF NOT EXISTS "contract_drafts_backup_20261208" AS SELECT * FROM "contract_drafts";
