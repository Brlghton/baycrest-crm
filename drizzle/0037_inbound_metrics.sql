ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS first_response_at timestamptz;
--> statement-breakpoint
ALTER TABLE inbound_calls
  ADD COLUMN IF NOT EXISTS triage_completed boolean,
  ADD COLUMN IF NOT EXISTS closing_at timestamptz,
  ADD COLUMN IF NOT EXISTS attendance text;
