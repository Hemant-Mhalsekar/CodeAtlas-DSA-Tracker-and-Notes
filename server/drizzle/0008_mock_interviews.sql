CREATE TYPE "public"."mock_status" AS ENUM('ACTIVE', 'FINISHED');--> statement-breakpoint
CREATE TABLE "mock_interviews" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"status" "mock_status" DEFAULT 'ACTIVE' NOT NULL,
	"minutes" integer NOT NULL,
	"level" text NOT NULL,
	"topics" text[] DEFAULT '{}' NOT NULL,
	"problems" jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ratings" jsonb,
	"reflection" text,
	"score" integer
);
--> statement-breakpoint
ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mock_interviews_user_idx" ON "mock_interviews" USING btree ("user_id","started_at");