-- Outreach sequence statuses. Day 0 Loom, 1 follow-up, 2 call 1, 3 email, 5 call 2, 6 email follow-up, 8 call 3.
-- Existing people keep their current status.
INSERT INTO "outreach_statuses" ("key", "label", "position") VALUES
	('follow_up_sent', 'Follow-up sent', 4),
	('call_1', 'Call 1', 5),
	('email_sent', 'Email sent', 6),
	('call_2', 'Call 2', 7),
	('email_follow_up', 'Email follow-up', 8),
	('call_3', 'Call 3', 9)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "outreach_statuses" SET "position" = CASE "key"
	WHEN 'not_contacted' THEN 0
	WHEN 'invite_sent' THEN 1
	WHEN 'connected' THEN 2
	WHEN 'loom_sent' THEN 3
	WHEN 'follow_up_sent' THEN 4
	WHEN 'call_1' THEN 5
	WHEN 'email_sent' THEN 6
	WHEN 'call_2' THEN 7
	WHEN 'email_follow_up' THEN 8
	WHEN 'call_3' THEN 9
	WHEN 'replied' THEN 10
	ELSE 100 + "position"
END;
