-- 2026-12-08 (Grok Bot): default payment link is now the live Stripe link for $6,500 USD upfront for 10 qualified leads (cards only).
-- Backs up every contract draft first. Only drafts not yet sent to DocuSeal that still hold the old $6,500 link (5 consultations) move to the new link.
CREATE TABLE IF NOT EXISTS "contract_drafts_backup_20261208b" AS SELECT * FROM "contract_drafts";--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "payment_link" SET DEFAULT 'https://buy.stripe.com/28EfZh2oOcMtasUbPa48004';--> statement-breakpoint
UPDATE "contract_drafts" SET "payment_link" = 'https://buy.stripe.com/28EfZh2oOcMtasUbPa48004', "updated_at" = now() WHERE "payment_link" = 'https://buy.stripe.com/3cI14n0gG7s99oQ5qM48003' AND "docuseal_submission_id" IS NULL;
