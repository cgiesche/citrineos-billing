CREATE TABLE "sync_status" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"last_success_at" timestamp with time zone,
	"problem" jsonb,
	CONSTRAINT "sync_status_single_row_check" CHECK ("sync_status"."id")
);
