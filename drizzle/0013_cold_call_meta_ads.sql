-- Cold Calls: Meta Ad Library link for firms running Meta ads.
ALTER TABLE "cold_call_leads" ADD COLUMN IF NOT EXISTS "meta_ads" text;
