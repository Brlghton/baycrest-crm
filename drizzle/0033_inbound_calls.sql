CREATE TABLE IF NOT EXISTS inbound_calls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 inquiry_id uuid NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
 result text NOT NULL,
 logged_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS inbound_calls_by_lead ON inbound_calls (inquiry_id, logged_at);
