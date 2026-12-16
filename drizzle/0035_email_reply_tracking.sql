-- 2026-12-16: reply tracking for the Email tab.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_their_last_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_my_last_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_reply_thread_id" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_checked_at" timestamp with time zone;
