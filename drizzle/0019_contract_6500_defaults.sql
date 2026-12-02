-- 2026-12-02 (Grok Bot): contract defaults for the $6,500 offer ($5,000 non-refundable ad and setup fund + $300 per delivered consultation, prorated refund).
-- Back up every draft first. Drop contract_drafts_backup_20261202 only after the new defaults are confirmed.
CREATE TABLE IF NOT EXISTS "contract_drafts_backup_20261202" AS SELECT * FROM "contract_drafts";--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "price_per_consultation" SET DEFAULT 300;--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "payment_link" SET DEFAULT 'https://buy.stripe.com/3cI14n0gG7s99oQ5qM48003';--> statement-breakpoint
UPDATE "contract_drafts" SET "price_per_consultation" = 300, "updated_at" = now() WHERE "price_per_consultation" = 1700 AND "docuseal_submission_id" IS NULL;--> statement-breakpoint
UPDATE "contract_drafts" SET "payment_link" = 'https://buy.stripe.com/3cI14n0gG7s99oQ5qM48003', "updated_at" = now() WHERE "payment_link" = 'https://buy.stripe.com/cNi3cv6F4eUBbwY7yU48002' AND "docuseal_submission_id" IS NULL;
