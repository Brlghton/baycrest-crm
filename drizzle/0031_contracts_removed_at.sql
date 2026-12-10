-- 2026-12-09 (Claude): lets a person be removed from the Contracts tab without deleting the inquiry.
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "contracts_removed_at" timestamp with time zone;
