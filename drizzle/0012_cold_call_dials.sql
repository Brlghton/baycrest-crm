-- Cold Calls: Status and Outcome become fixed options that feed Metrics. Each Outcome pick is one dial.
UPDATE "cold_call_leads" SET "status" = 'not_called'
WHERE "status" IS NULL OR "status" NOT IN ('not_called', 'calling', 'booked', 'closed', 'not_interested', 'bad_number');--> statement-breakpoint
UPDATE "cold_call_leads" SET "outcome" = NULL
WHERE "outcome" IS NOT NULL AND "outcome" NOT IN ('no_answer', 'gatekeeper', 'wrong_number', 'not_interested', 'call_back', 'booked');--> statement-breakpoint
ALTER TABLE "cold_call_leads" ALTER COLUMN "status" SET DEFAULT 'not_called';--> statement-breakpoint
ALTER TABLE "cold_call_leads" ALTER COLUMN "status" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cold_call_leads" ADD COLUMN IF NOT EXISTS "booked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cold_call_leads" ADD COLUMN IF NOT EXISTS "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cold_call_leads" DROP COLUMN IF EXISTS "last_called_at";--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cold_call_dials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL REFERENCES "cold_call_leads"("id") ON DELETE cascade,
	"outcome" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cold_call_dials_occurred_idx" ON "cold_call_dials" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cold_call_dials_lead_idx" ON "cold_call_dials" USING btree ("lead_id");
