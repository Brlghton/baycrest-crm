-- Interview or pitch tag, daily batch date, Gmail thread for follow-up replies, auto-detected reply time (2026-12-06).
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "outreach_type" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "batch_date" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "gmail_thread_id" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "gmail_message_id" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "replied_at" timestamp with time zone;--> statement-breakpoint
UPDATE "prospects" SET "outreach_type" = 'pitch' WHERE "outreach_type" IS NULL AND ("step" IS NOT NULL OR "loom_sent_at" IS NOT NULL);
