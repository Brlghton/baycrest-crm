-- Outreach split into four columns (2026-11-27): LinkedIn status, Primary method, Follow-up step, Outcome.
-- The old single Status (status_id) is kept untouched so an older build can still run.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "linkedin_status" text DEFAULT 'not_connected' NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "primary_channel" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "step" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "step_changed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "prospects" AS p SET
	"linkedin_status" = CASE
		WHEN s."key" = 'invite_sent' THEN 'invite_sent'
		WHEN s."key" = 'connected' THEN 'connected'
		-- Anyone already in the sequence sent their Loom on LinkedIn, so they're connected.
		WHEN s."key" IN ('loom_sent', 'follow_up_sent', 'call_1', 'email_sent', 'call_2', 'email_follow_up', 'call_3', 'replied')
			AND nullif(trim(p."linkedin_url"), '') IS NOT NULL THEN 'connected'
		ELSE 'not_connected'
	END,
	"step" = CASE s."key"
		WHEN 'loom_sent' THEN 'loom_sent'
		WHEN 'follow_up_sent' THEN 'follow_up_1'
		WHEN 'call_1' THEN 'call_1'
		WHEN 'email_sent' THEN 'follow_up_2'
		WHEN 'call_2' THEN 'call_2'
		WHEN 'email_follow_up' THEN 'follow_up_3'
		WHEN 'call_3' THEN 'call_3'
		ELSE NULL
	END,
	"step_changed_at" = CASE
		WHEN s."key" IN ('loom_sent', 'follow_up_sent', 'call_1', 'email_sent', 'call_2', 'email_follow_up', 'call_3') THEN p."status_changed_at"
		ELSE NULL
	END,
	"primary_channel" = CASE
		WHEN nullif(trim(p."linkedin_url"), '') IS NULL THEN 'email'
		WHEN s."key" IN ('connected', 'loom_sent', 'follow_up_sent', 'call_1', 'email_sent', 'call_2', 'email_follow_up', 'call_3', 'replied') THEN 'linkedin'
		ELSE NULL
	END
FROM "outreach_statuses" AS s
WHERE s."id" = p."status_id";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prospects_step_idx" ON "prospects" ("step");
