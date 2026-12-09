-- Call Window and Call Hours left the v4 contract. Columns stay so older drafts keep their values.
-- Dropping NOT NULL and the defaults is safe to run twice. No rows are updated or deleted.
ALTER TABLE "contract_drafts" ALTER COLUMN "call_window" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "call_window" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "call_hours" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contract_drafts" ALTER COLUMN "call_hours" DROP DEFAULT;
