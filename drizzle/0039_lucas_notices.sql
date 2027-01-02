ALTER TABLE inbound_calls
  ADD COLUMN IF NOT EXISTS receptionist text,
  ADD COLUMN IF NOT EXISTS call_notes text,
  ADD COLUMN IF NOT EXISTS recap text,
  ADD COLUMN IF NOT EXISTS called_at timestamptz;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS lucas_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL UNIQUE REFERENCES inbound_calls(id) ON DELETE CASCADE,
  inquiry_id uuid NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  message text NOT NULL,
  status text NOT NULL,
  channel text,
  slack_ts text,
  error text,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
