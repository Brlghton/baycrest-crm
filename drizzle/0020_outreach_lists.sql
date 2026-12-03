-- Two Outreach lists (2026-12-02): which list a person came from, where the lead file came from, and when
-- a LinkedIn connection request was sent and accepted. All new columns are nullable; existing rows are untouched.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "list_tag" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "source" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "invite_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "accepted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prospects_list_tag_idx" ON "prospects" ("list_tag");
