-- 2026-12-20: Stripe checkout marks a contract draft paid. Additive only.
ALTER TABLE "contract_drafts" ADD COLUMN IF NOT EXISTS "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contract_drafts" ADD COLUMN IF NOT EXISTS "paid_amount_cents" integer;--> statement-breakpoint
ALTER TABLE "contract_drafts" ADD COLUMN IF NOT EXISTS "stripe_session_id" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_drafts_stripe_session_idx" ON "contract_drafts" USING btree ("stripe_session_id");
