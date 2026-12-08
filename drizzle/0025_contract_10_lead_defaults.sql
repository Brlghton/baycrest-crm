-- 2026-12-07 (Grok Bot): contract defaults for the $6,000 offer (10 qualified leads, $4,000 base + $200 refunded per lead not delivered).
-- Backs up every draft first. Only drafts not yet sent to DocuSeal that still hold the old defaults (5 per batch, $300) move to 10 and $200.
-- The payment link default is unchanged: the new $6,000 Stripe link is still pending.
CREATE TABLE IF NOT EXISTS "contract_drafts_backup_20261207" AS SELECT * FROM "contract_drafts";--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "consultations_per_batch" SET DEFAULT 10;--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "price_per_consultation" SET DEFAULT 200;--> statement-breakpoint
UPDATE "contract_drafts" SET "consultations_per_batch" = 10, "updated_at" = now() WHERE "consultations_per_batch" = 5 AND "docuseal_submission_id" IS NULL;--> statement-breakpoint
UPDATE "contract_drafts" SET "price_per_consultation" = 200, "updated_at" = now() WHERE "price_per_consultation" = 300 AND "docuseal_submission_id" IS NULL;
