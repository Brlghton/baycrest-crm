-- Additive LinkedIn and email interview workflow columns on prospects.
-- Existing rows, Loom fields, inquiries, and contract drafts are left as they are.
-- New timestamps start null, so historical Loom invites are not counted as the new daily connects.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_flow" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_connect_note" boolean;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_connect_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_interview_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_booked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_skipped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_flow" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_booked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "email_passed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prospects_li_connect_sent_idx" ON "prospects" ("li_connect_sent_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prospects_email_sent_idx" ON "prospects" ("email_sent_at");
