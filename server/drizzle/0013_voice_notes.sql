CREATE TABLE "voice_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_problem_id" text NOT NULL,
	"duration_ms" integer NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "voice_notes" ADD CONSTRAINT "voice_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_notes" ADD CONSTRAINT "voice_notes_user_problem_id_user_problems_id_fk" FOREIGN KEY ("user_problem_id") REFERENCES "public"."user_problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voice_notes_problem_idx" ON "voice_notes" USING btree ("user_problem_id","created_at");--> statement-breakpoint
CREATE INDEX "voice_notes_user_idx" ON "voice_notes" USING btree ("user_id");