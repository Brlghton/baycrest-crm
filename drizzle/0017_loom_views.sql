-- Loom view stats, filled by POST /api/outreach/loom-stats. Additive only; existing rows stay at 0 / null until the first sync.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_views" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_watch_seconds" integer;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_watch_percent" integer;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_last_viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "loom_stats_synced_at" timestamp with time zone;
