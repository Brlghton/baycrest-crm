ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "outcome" text;--> statement-breakpoint
UPDATE "prospects" SET "outcome" = CASE
	WHEN "closed_at" IS NOT NULL THEN 'closed'
	WHEN "call_booked_at" IS NOT NULL THEN 'booked'
	WHEN "positive_reply_at" IS NOT NULL THEN 'positive_reply'
	ELSE NULL
END
WHERE "outcome" IS NULL;
