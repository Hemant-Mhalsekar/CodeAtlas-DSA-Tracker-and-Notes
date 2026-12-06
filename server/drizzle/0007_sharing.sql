CREATE TYPE "public"."share_mode" AS ENUM('PRIVATE', 'FRIENDS', 'PUBLIC');--> statement-breakpoint
ALTER TABLE "user_problems" ADD COLUMN "share_mode" "share_mode" DEFAULT 'PRIVATE' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_problems" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "user_problems" ADD COLUMN "shared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_problems" ADD CONSTRAINT "user_problems_share_token_unique" UNIQUE("share_token");