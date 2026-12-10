-- 2026-12-09 (Claude): offer moves to $7,000 for 10 qualified leads. The $6,500 Stripe link is no longer the default.
-- Backs up every contract draft first. Only drafts not yet sent to DocuSeal that hold the $6,500 link are cleared.
CREATE TABLE IF NOT EXISTS "contract_drafts_backup_20261209" AS SELECT * FROM "contract_drafts";--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "payment_link" SET DEFAULT '';--> statement-breakpoint
UPDATE "contract_drafts" SET "payment_link" = '', "updated_at" = now() WHERE "payment_link" = 'https://buy.stripe.com/28EfZh2oOcMtasUbPa48004' AND "docuseal_submission_id" IS NULL;
