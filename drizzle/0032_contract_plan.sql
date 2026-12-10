-- 2026-12-09 (Claude): each contract is either upfront ($7,000) or partial ($5,000 + $200 per lead).
ALTER TABLE "contract_drafts" ADD COLUMN IF NOT EXISTS "plan" text;--> statement-breakpoint
UPDATE "contract_drafts" SET "plan" = 'upfront' WHERE "docuseal_submission_id" IS NOT NULL;
