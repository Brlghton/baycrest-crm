ALTER TABLE "contract_drafts" ALTER COLUMN "price_per_consultation" SET DEFAULT 1700;--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "payment_link" SET DEFAULT 'https://buy.stripe.com/cNi3cv6F4eUBbwY7yU48002';--> statement-breakpoint
UPDATE "contract_drafts" SET "price_per_consultation" = 1700, "updated_at" = now() WHERE "price_per_consultation" = 1200 AND "docuseal_submission_id" IS NULL;--> statement-breakpoint
UPDATE "contract_drafts" SET "payment_link" = 'https://buy.stripe.com/cNi3cv6F4eUBbwY7yU48002', "updated_at" = now() WHERE btrim("payment_link") = '' AND "docuseal_submission_id" IS NULL;
