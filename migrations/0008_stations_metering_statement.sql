CREATE TYPE "public"."metering_statement" AS ENUM('signedRecords', 'conformityAssessedMeter', 'notStated');--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "metering_statement" "metering_statement" DEFAULT 'notStated' NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "metering_statement_changed_by" uuid;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "metering_statement_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_metering_statement_changed_by_users_id_fk" FOREIGN KEY ("metering_statement_changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_metering_statement_change_check" CHECK (num_nulls("stations"."metering_statement_changed_by", "stations"."metering_statement_changed_at") IN (0, 2));