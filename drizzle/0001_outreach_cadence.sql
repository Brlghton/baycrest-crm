CREATE TABLE "outreach_statuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text,
	"label" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outreach_statuses_key_unique" UNIQUE("key")
);
--> statement-breakpoint
INSERT INTO "outreach_statuses" ("key", "label", "position") VALUES
	('not_contacted', 'Not contacted', 0),
	('invite_sent', 'Invite sent', 1),
	('connected', 'Connected', 2),
	('loom_sent', 'Loom sent', 3),
	('replied', 'Replied', 4);
--> statement-breakpoint
CREATE TABLE "touch_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prospect_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"channel" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "action_items" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "action_items" CASCADE;--> statement-breakpoint
DROP INDEX "prospects_created_at_idx";--> statement-breakpoint
ALTER TABLE "prospects" ALTER COLUMN "name" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "status_id" uuid;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "status_changed_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "last_touched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "loom_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "loom_channel" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "follow_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "called_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "positive_reply_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "call_booked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "prospects" SET
	"loom_sent_at" = "step1_done_at",
	"loom_channel" = "step1_channel",
	"follow_up_at" = "step2_done_at",
	"called_at" = "step3_done_at",
	"last_touched_at" = (
		SELECT MAX(v) FROM (VALUES ("step1_done_at"), ("step2_done_at"), ("step3_done_at")) AS t(v)
	),
	"status_changed_at" = COALESCE("sequence_start_date"::timestamp with time zone, "created_at"),
	"status_id" = (
		SELECT "id" FROM "outreach_statuses" WHERE "key" = CASE
			WHEN "prospects"."step1_done_at" IS NOT NULL THEN 'loom_sent'
			WHEN "prospects"."status" IS NOT NULL AND "prospects"."status" <> 'new' THEN 'invite_sent'
			ELSE 'not_contacted'
		END
	);
--> statement-breakpoint
INSERT INTO "touch_events" ("prospect_id", "kind", "channel", "occurred_at")
SELECT "id", 'loom_sent', "step1_channel", "step1_done_at" FROM "prospects" WHERE "step1_done_at" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "touch_events" ("prospect_id", "kind", "occurred_at")
SELECT "id", 'follow_up', "step2_done_at" FROM "prospects" WHERE "step2_done_at" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "touch_events" ("prospect_id", "kind", "channel", "occurred_at")
SELECT "id", 'call', 'phone', "step3_done_at" FROM "prospects" WHERE "step3_done_at" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "prospects" ALTER COLUMN "status_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ALTER COLUMN "status_changed_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ALTER COLUMN "status_changed_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "touch_events" ADD CONSTRAINT "touch_events_prospect_id_prospects_id_fk" FOREIGN KEY ("prospect_id") REFERENCES "public"."prospects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outreach_statuses_position_idx" ON "outreach_statuses" USING btree ("position");--> statement-breakpoint
CREATE INDEX "touch_events_occurred_idx" ON "touch_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "touch_events_prospect_idx" ON "touch_events" USING btree ("prospect_id");--> statement-breakpoint
ALTER TABLE "prospects" ADD CONSTRAINT "prospects_status_id_outreach_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."outreach_statuses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prospects_status_idx" ON "prospects" USING btree ("status_id");--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "loom_url";--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "sequence_start_date";--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "step1_done_at";--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "step1_channel";--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "step2_done_at";--> statement-breakpoint
ALTER TABLE "prospects" DROP COLUMN "step3_done_at";
