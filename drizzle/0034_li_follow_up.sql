-- 2026-12-16: one LinkedIn follow up, two days after the first message.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "li_followed_up_at" timestamp with time zone;
