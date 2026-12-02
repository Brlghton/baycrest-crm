-- Loom follow-up sequences (2026-12-02): calls are gone. A call step reads as the follow-up it came after.
-- Only call_N rows change; their step_changed_at, Loom date and history stay as they are. Safe to run twice.
UPDATE "prospects" SET "step" = 'follow_up_1' WHERE "step" = 'call_1';--> statement-breakpoint
UPDATE "prospects" SET "step" = 'follow_up_2' WHERE "step" = 'call_2';--> statement-breakpoint
UPDATE "prospects" SET "step" = 'follow_up_3' WHERE "step" = 'call_3';
