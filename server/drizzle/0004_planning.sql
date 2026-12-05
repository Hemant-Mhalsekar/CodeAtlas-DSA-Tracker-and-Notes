CREATE TYPE "public"."goal_kind" AS ENUM('TOTAL', 'EASY', 'MEDIUM', 'HARD', 'TOPIC');--> statement-breakpoint
CREATE TYPE "public"."plan_kind" AS ENUM('PROBLEM', 'TOPIC', 'REVISION', 'CUSTOM');--> statement-breakpoint
CREATE TABLE "focus_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_problem_id" text,
	"label" text,
	"minutes" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"month" text NOT NULL,
	"kind" "goal_kind" NOT NULL,
	"topic_id" text DEFAULT '' NOT NULL,
	"target" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"kind" "plan_kind" NOT NULL,
	"title" text NOT NULL,
	"problem_slug" text,
	"difficulty" "difficulty",
	"topic" text,
	"note" text,
	"done" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "interview_date" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "interview_title" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "interview_focus" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_problem_id_user_problems_id_fk" FOREIGN KEY ("user_problem_id") REFERENCES "public"."user_problems"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "focus_sessions_user_idx" ON "focus_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "goals_unique_idx" ON "goals" USING btree ("user_id","month","kind","topic_id");--> statement-breakpoint
CREATE INDEX "plan_items_user_date_idx" ON "plan_items" USING btree ("user_id","date");