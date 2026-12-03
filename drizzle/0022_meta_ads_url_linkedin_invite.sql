-- Meta Ad Library link + check date, and the LinkedIn invite A/B checkbox (2026-12-03). Existing rows untouched.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "meta_ads_url" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "meta_ads_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "linkedin_invite" boolean DEFAULT false NOT NULL;
