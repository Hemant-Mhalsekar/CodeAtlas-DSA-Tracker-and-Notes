ALTER TABLE "leetcode_snapshots" ADD COLUMN "contest" jsonb;--> statement-breakpoint
ALTER TABLE "leetcode_snapshots" ADD COLUMN "contest_history" jsonb DEFAULT '[]'::jsonb NOT NULL;