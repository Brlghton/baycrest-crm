-- Loom link, call time and draft timestamp for the Email queue Send a Loom button, plus a small server-side secrets table (2026-12-03). Existing rows untouched.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_url" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "call_time" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_draft_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "app_secrets" ("key" text PRIMARY KEY NOT NULL, "value" text NOT NULL, "updated_at" timestamp with time zone DEFAULT now() NOT NULL);
