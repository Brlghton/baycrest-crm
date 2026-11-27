ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_state" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_note" text;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_phone" text;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_first_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_follow_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_last_inbound_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "sms_needs_brighton" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "inquiries" SET "sms_state" = 'skipped', "sms_note" = 'Before auto texting existed';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inquiries_sms_state_idx" ON "inquiries" USING btree ("sms_state");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sms_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inquiry_id" uuid REFERENCES "inquiries"("id") ON DELETE CASCADE,
	"direction" text NOT NULL,
	"kind" text NOT NULL,
	"to_phone" text,
	"from_phone" text,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"twilio_sid" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sms_messages_inquiry_idx" ON "sms_messages" USING btree ("inquiry_id", "created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sms_messages_twilio_sid_idx" ON "sms_messages" USING btree ("twilio_sid") WHERE "twilio_sid" IS NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sms_opt_outs" (
	"phone" text PRIMARY KEY NOT NULL,
	"source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
