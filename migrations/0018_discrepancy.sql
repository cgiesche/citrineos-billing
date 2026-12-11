CREATE TABLE "discrepancies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_line_id" uuid,
	"charging_receipt_line_id" uuid,
	"cause" text NOT NULL,
	"field" text NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"raised_at" timestamp with time zone NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" uuid,
	"acknowledgement_note" text DEFAULT '' NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "discrepancies_line_check" CHECK (num_nonnulls("discrepancies"."invoice_line_id", "discrepancies"."charging_receipt_line_id") = 1),
	CONSTRAINT "discrepancies_cause_check" CHECK ("discrepancies"."cause" IN ('sync', 'assignment', 'householdPrice')),
	CONSTRAINT "discrepancies_acknowledgement_check" CHECK (("discrepancies"."acknowledged_at" IS NULL) = ("discrepancies"."acknowledged_by" IS NULL) AND ("discrepancies"."acknowledgement_note" = '' OR "discrepancies"."acknowledged_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_invoice_line_id_invoice_lines_id_fk" FOREIGN KEY ("invoice_line_id") REFERENCES "public"."invoice_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_charging_receipt_line_id_charging_receipt_lines_id_fk" FOREIGN KEY ("charging_receipt_line_id") REFERENCES "public"."charging_receipt_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_acknowledged_by_users_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discrepancies_invoice_line_idx" ON "discrepancies" USING btree ("invoice_line_id");--> statement-breakpoint
CREATE INDEX "discrepancies_charging_receipt_line_idx" ON "discrepancies" USING btree ("charging_receipt_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "discrepancies_open_invoice_line_key" ON "discrepancies" USING btree ("invoice_line_id","cause","field") WHERE "discrepancies"."ended_at" IS NULL AND "discrepancies"."acknowledged_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "discrepancies_open_charging_receipt_line_key" ON "discrepancies" USING btree ("charging_receipt_line_id","cause","field") WHERE "discrepancies"."ended_at" IS NULL AND "discrepancies"."acknowledged_at" IS NULL;