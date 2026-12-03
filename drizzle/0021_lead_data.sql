-- Lead data returned by the sourcing and verification tools (2026-12-02). All nullable; existing rows untouched.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "state" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_status" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_confidence" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamp with time zone;
