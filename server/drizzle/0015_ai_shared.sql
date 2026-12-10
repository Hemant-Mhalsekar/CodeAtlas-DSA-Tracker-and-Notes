CREATE TABLE "ai_shared" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"content" text NOT NULL,
	"model" text NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_shared_kind_key_pk" PRIMARY KEY("kind","key")
);
