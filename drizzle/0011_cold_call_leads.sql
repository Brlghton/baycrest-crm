-- Cold Calls lead list (imported from a CSV or a Google Sheet, like Outreach People).
CREATE TABLE IF NOT EXISTS "cold_call_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"role" text,
	"firm" text,
	"phone" text,
	"email" text,
	"linkedin_url" text,
	"location" text,
	"website" text,
	"status" text,
	"outcome" text,
	"last_called_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cold_call_leads_created_at_idx" ON "cold_call_leads" USING btree ("created_at");
